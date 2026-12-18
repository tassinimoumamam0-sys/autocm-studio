#!/usr/bin/env python3
"""AutoCM — moteur de rendu et de publication YouTube (exécuté sur GitHub Actions).

Flux :
  1. Récupère la tâche via l'API AutoCM (protégée par CRON_SECRET).
  2. Télécharge des clips libres de droits depuis Pixabay.
  3. Génère la voix off (edge-tts, repli gTTS).
  4. Assemble une vidéo MP4 H.264 + AAC avec FFmpeg et sous-titres incrustés.
  5. Obtient un access_token YouTube frais via l'API AutoCM (jamais de refresh token ici).
  6. Publie la vidéo via YouTube Data API v3 (upload résumable par blocs).
  7. Met à jour la tâche (published / failed) via le callback AutoCM.

Aucun secret n'est reçu du déclencheur : seuls APP_URL, CRON_SECRET et PIXABAY_API_KEY
sont lus depuis les secrets GitHub Actions. Le refresh token YouTube reste dans Turso.
"""

from __future__ import annotations

import asyncio
import json
import math
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path
from typing import Any

import requests

PIXABAY_API_URL = "https://pixabay.com/api/videos/"
YOUTUBE_UPLOAD_URL = "https://www.googleapis.com/upload/youtube/v3/videos"
YOUTUBE_CATEGORY_ID = "22"
DEFAULT_VOICES = {"fr": "fr-FR-DeniseNeural", "en": "en-US-AriaNeural"}
FALLBACK_QUERIES = ["technology", "business", "africa", "city", "solar energy", "nature"]
TARGET_CLIPS = 5
MAX_CANDIDATES = 14
MAX_CLIP_BYTES = 160 * 1024 * 1024
UPLOAD_CHUNK_BYTES = 8 * 1024 * 1024  # multiple de 256 Kio, recommandé par YouTube
TAIL_PAD_SECONDS = 1.3
SEGMENT_SECONDS = 5.0

RUNTIME_SECRETS: list[str] = []


class PipelineError(RuntimeError):
    """Erreur fonctionnelle avec un message clair à afficher dans AutoCM."""


# --------------------------------------------------------------------------- #
# Configuration & helpers HTTP
# --------------------------------------------------------------------------- #


def env_required(name: str) -> str:
    value = os.environ.get(name, "").strip()
    if not value:
        raise PipelineError(
            f"Variable d'environnement manquante dans GitHub Actions : {name}. "
            "Ajoutez-la dans Settings → Secrets and variables → Actions."
        )
    return value


def redact(text: str) -> str:
    result = str(text)
    secrets = [os.environ.get("CRON_SECRET", ""), os.environ.get("PIXABAY_API_KEY", ""), *RUNTIME_SECRETS]
    for secret in secrets:
        if secret and len(secret) >= 6:
            result = result.replace(secret, "[masqué]")
    return result


def sanitize_error(error: Any, max_length: int = 1500) -> str:
    message = redact(str(error))
    message = re.sub(r"\s+", " ", message).strip()
    if len(message) > max_length:
        message = message[: max_length - 1] + "…"
    return message or "Erreur inconnue pendant le rendu."


def response_detail(response: requests.Response, max_length: int = 500) -> str:
    """Extrait un message d'erreur lisible (API AutoCM, Pixabay, Google/YouTube)."""
    try:
        payload = response.json()
    except ValueError:
        return (response.text or "").strip()[:max_length] or f"HTTP {response.status_code}"

    if isinstance(payload, dict):
        error = payload.get("error")
        if isinstance(error, dict):
            message = str(error.get("message") or "").strip()
            reason = ""
            errors = error.get("errors")
            if isinstance(errors, list) and errors and isinstance(errors[0], dict):
                reason = str(errors[0].get("reason") or "").strip()
            detail = message or "Erreur API"
            if reason and reason not in detail:
                detail = f"{detail} [{reason}]"
            return f"HTTP {response.status_code} — {detail}"[:max_length]
        if isinstance(error, str) and error:
            return f"HTTP {response.status_code} — {error}"[:max_length]
        for key in ("message", "error_description"):
            if isinstance(payload.get(key), str) and payload.get(key):
                return f"HTTP {response.status_code} — {payload[key]}"[:max_length]
    return f"HTTP {response.status_code} — {str(payload)[:max_length]}"


class AutoCMClient:
    def __init__(self, app_url: str, cron_secret: str, job_id: str, workflow_run_url: str | None) -> None:
        self.app_url = app_url.rstrip("/")
        self.job_id = job_id
        self.workflow_run_url = workflow_run_url
        self.session = requests.Session()
        self.session.headers.update(
            {
                "Authorization": f"Bearer {cron_secret}",
                "Accept": "application/json",
                "User-Agent": "AutoCM-Pipeline/1.0",
            }
        )

    def _url(self, path: str) -> str:
        return f"{self.app_url}{path}"

    def fetch_job(self) -> dict[str, Any]:
        try:
            response = self.session.get(
                self._url("/api/automation/youtube"),
                params={"jobId": self.job_id},
                timeout=30,
            )
        except requests.RequestException as exc:
            raise PipelineError(f"Impossible de joindre AutoCM pour récupérer la tâche : {exc}") from exc
        if response.status_code != 200:
            raise PipelineError(f"Récupération de la tâche refusée par AutoCM ({response_detail(response)})")
        payload = response.json()
        job = payload.get("job") if isinstance(payload, dict) else None
        if not isinstance(job, dict) or not job.get("jobId"):
            raise PipelineError("Réponse AutoCM invalide : tâche absente.")
        if not isinstance(job.get("voiceoverScript"), str) or len(job["voiceoverScript"].strip()) < 20:
            raise PipelineError("La tâche ne contient pas de script de voix off exploitable.")
        return job

    def fetch_youtube_token(self) -> dict[str, Any]:
        try:
            response = self.session.get(
                self._url("/api/automation/youtube/token"),
                params={"jobId": self.job_id},
                timeout=30,
            )
        except requests.RequestException as exc:
            raise PipelineError(f"Impossible de joindre AutoCM pour obtenir le token YouTube : {exc}") from exc
        if response.status_code != 200:
            raise PipelineError(f"Token YouTube indisponible ({response_detail(response)})")
        payload = response.json()
        token = payload.get("accessToken") if isinstance(payload, dict) else None
        if not isinstance(token, str) or not token:
            raise PipelineError("AutoCM n'a pas renvoyé d'access_token YouTube.")
        RUNTIME_SECRETS.append(token)
        return payload

    def callback(self, status: str, *, critical: bool = True, **extra: Any) -> bool:
        body: dict[str, Any] = {"jobId": self.job_id, "status": status}
        if self.workflow_run_url:
            body["workflowRunUrl"] = self.workflow_run_url
        for key, value in extra.items():
            if value is not None:
                body[key] = value

        last_error = "erreur inconnue"
        for attempt in range(1, 4):
            try:
                response = self.session.post(
                    self._url("/api/automation/youtube/callback"),
                    json=body,
                    timeout=30,
                )
                if response.status_code == 200:
                    return True
                last_error = response_detail(response)
                if 400 <= response.status_code < 500:
                    break
            except requests.RequestException as exc:
                last_error = str(exc)
            if attempt < 3:
                time.sleep(2 * attempt)
        message = f"Callback AutoCM « {status} » échoué : {last_error}"
        print(f"[AutoCM] {message}", file=sys.stderr)
        if critical:
            raise PipelineError(message)
        return False


# --------------------------------------------------------------------------- #
# Pixabay : recherche et téléchargement de clips
# --------------------------------------------------------------------------- #


def pick_pixabay_rendition(video: dict[str, Any]) -> tuple[str, int, int] | None:
    for key in ("large", "medium", "small", "tiny"):
        rendition = video.get(key)
        if not isinstance(rendition, dict):
            continue
        url = rendition.get("url")
        if not isinstance(url, str) or not url.startswith("http"):
            continue
        width = int(rendition.get("width") or 0)
        height = int(rendition.get("height") or 0)
        return url, width, height
    return None


def search_pixabay(query: str, api_key: str, per_page: int = 8) -> list[dict[str, Any]]:
    params = {
        "key": api_key,
        "q": query,
        "video_type": "film",
        "safesearch": "true",
        "order": "popular",
        "per_page": per_page,
        "page": 1,
    }
    try:
        response = requests.get(
            PIXABAY_API_URL,
            params=params,
            timeout=30,
            headers={"User-Agent": "AutoCM-Pipeline/1.0"},
        )
    except requests.RequestException as exc:
        raise PipelineError(f"Pixabay injoignable pour « {query} » : {exc}") from exc
    if response.status_code != 200:
        raise PipelineError(f"API Pixabay en erreur pour « {query} » ({response_detail(response)})")
    try:
        payload = response.json()
    except ValueError as exc:
        raise PipelineError(f"Réponse Pixabay illisible pour « {query} ».") from exc
    hits = payload.get("hits") if isinstance(payload, dict) else None
    return [hit for hit in hits if isinstance(hit, dict)] if isinstance(hits, list) else []


def download_file(url: str, destination: Path, max_bytes: int) -> None:
    part_path = destination.with_suffix(destination.suffix + ".part")
    try:
        with requests.get(
            url,
            stream=True,
            timeout=(20, 120),
            headers={"User-Agent": "AutoCM-Pipeline/1.0"},
        ) as response:
            if response.status_code != 200:
                raise PipelineError(f"Téléchargement du clip échoué (HTTP {response.status_code}).")
            declared_size = int(response.headers.get("Content-Length") or 0)
            if declared_size > max_bytes:
                raise PipelineError("Clip trop volumineux (limite de sécurité dépassée).")
            written = 0
            with open(part_path, "wb") as handle:
                for chunk in response.iter_content(chunk_size=1024 * 512):
                    if not chunk:
                        continue
                    written += len(chunk)
                    if written > max_bytes:
                        raise PipelineError("Clip trop volumineux pendant le téléchargement.")
                    handle.write(chunk)
        if written < 10_000:
            raise PipelineError("Fichier vidéo vide ou tronqué.")
        part_path.replace(destination)
    finally:
        if part_path.exists():
            try:
                part_path.unlink()
            except OSError:
                pass


def download_pixabay_clips(job: dict[str, Any], clips_dir: Path, api_key: str) -> list[dict[str, Any]]:
    raw_queries = job.get("pixabaySearchQueries") or []
    queries: list[str] = []
    seen_queries: set[str] = set()
    for item in raw_queries:
        if isinstance(item, str):
            query = item.strip()
            if query and query.lower() not in seen_queries:
                seen_queries.add(query.lower())
                queries.append(query)
    for fallback in FALLBACK_QUERIES:
        if fallback.lower() not in seen_queries:
            seen_queries.add(fallback.lower())
            queries.append(fallback)
    queries = queries[:9]

    candidates: list[dict[str, Any]] = []
    seen_ids: set[int] = set()
    search_errors: list[str] = []

    for query in queries:
        if len(candidates) >= MAX_CANDIDATES:
            break
        try:
            hits = search_pixabay(query, api_key)
        except PipelineError as exc:
            search_errors.append(str(exc))
            continue
        for hit in hits:
            try:
                hit_id = int(hit.get("id"))
            except (TypeError, ValueError):
                continue
            if hit_id in seen_ids:
                continue
            videos = hit.get("videos")
            rendition = pick_pixabay_rendition(videos) if isinstance(videos, dict) else None
            if not rendition:
                continue
            url, width, height = rendition
            seen_ids.add(hit_id)
            candidates.append(
                {
                    "id": hit_id,
                    "url": url,
                    "width": width,
                    "height": height,
                    "query": query,
                    "duration": float(hit.get("duration") or 0),
                }
            )
            if len(candidates) >= MAX_CANDIDATES:
                break

    if not candidates:
        detail = f" Dernière erreur Pixabay : {search_errors[-1]}" if search_errors else ""
        raise PipelineError(
            "Aucun clip vidéo trouvé sur Pixabay pour les requêtes de cette tâche "
            f"({', '.join(queries[:5])}).{detail}"
        )

    clips: list[dict[str, Any]] = []
    download_errors: list[str] = []
    for candidate in candidates:
        if len(clips) >= TARGET_CLIPS:
            break
        clip_path = clips_dir / f"clip_{len(clips):02d}.mp4"
        try:
            download_file(candidate["url"], clip_path, MAX_CLIP_BYTES)
            duration = probe_duration(clip_path)
            if duration <= 0.2:
                raise PipelineError("durée nulle")
        except Exception as exc:  # un clip défectueux ne doit pas bloquer tout le rendu
            download_errors.append(sanitize_error(exc, 200))
            if clip_path.exists():
                try:
                    clip_path.unlink()
                except OSError:
                    pass
            continue
        clips.append(
            {
                "path": clip_path,
                "id": candidate["id"],
                "duration": candidate["duration"] or duration,
                "query": candidate["query"],
            }
        )

    if not clips:
        detail = f" Dernière erreur : {download_errors[-1]}" if download_errors else ""
        raise PipelineError(f"Impossible de télécharger un clip Pixabay exploitable.{detail}")

    print(f"[AutoCM] {len(clips)} clip(s) Pixabay téléchargé(s) : {', '.join(c['query'] for c in clips)}")
    return clips


# --------------------------------------------------------------------------- #
# Voix off : edge-tts puis repli gTTS
# --------------------------------------------------------------------------- #


def synthesize_voice(job: dict[str, Any], workdir: Path) -> Path:
    raw_text = job.get("voiceoverScript") or ""
    text = re.sub(r"[ \t]+", " ", str(raw_text)).strip()
    if len(text) < 20:
        raise PipelineError("Script de voix off vide.")

    language = job.get("language") if job.get("language") in ("fr", "en") else "fr"
    fallback_voice = DEFAULT_VOICES.get(language, DEFAULT_VOICES["fr"])
    requested_voice = str(job.get("voice") or "")
    voice = requested_voice if re.match(r"^[a-z]{2,3}-[A-Z]{2}-[A-Za-z0-9]+Neural$", requested_voice) else fallback_voice

    edge_errors: list[str] = []
    for attempt in range(1, 3):
        out_path = workdir / f"voice_edge_{attempt}.mp3"
        try:
            import edge_tts  # import tardif pour que le repli gTTS fonctionne même si le paquet pose problème

            async def _run_edge() -> None:
                communicate = edge_tts.Communicate(text, voice, rate="+0%", volume="+0%")
                await communicate.save(str(out_path))

            asyncio.run(_run_edge())
            if out_path.exists() and out_path.stat().st_size > 1024 and probe_duration(out_path) > 1.0:
                print(f"[AutoCM] Voix off edge-tts générée ({voice}).")
                return out_path
            edge_errors.append("fichier audio vide ou trop court")
        except Exception as exc:
            edge_errors.append(sanitize_error(exc, 240))
        if attempt < 2:
            time.sleep(1.5)

    try:
        from gtts import gTTS

        out_path = workdir / "voice_gtts.mp3"
        gTTS(text=text, lang=("en" if language == "en" else "fr"), slow=False).save(str(out_path))
        if out_path.exists() and out_path.stat().st_size > 1024 and probe_duration(out_path) > 1.0:
            print("[AutoCM] Voix off générée avec le repli gTTS.")
            return out_path
        raise PipelineError("fichier gTTS vide")
    except Exception as exc:
        raise PipelineError(
            "Synthèse vocale impossible. "
            f"edge-tts : {'; '.join(edge_errors[-2:]) or 'échec inconnu'} | gTTS : {sanitize_error(exc, 240)}"
        ) from exc


# --------------------------------------------------------------------------- #
# FFmpeg : sous-titres, segments, assemblage final
# --------------------------------------------------------------------------- #


def run_ffmpeg(args: list[str], cwd: Path | None = None, timeout: int = 600) -> subprocess.CompletedProcess[str]:
    binary = shutil.which("ffmpeg")
    if not binary:
        raise PipelineError("FFmpeg est introuvable dans l'environnement d'exécution.")
    try:
        result = subprocess.run(
            [binary, *args],
            cwd=str(cwd) if cwd else None,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            timeout=timeout,
            check=False,
        )
    except subprocess.TimeoutExpired as exc:
        raise PipelineError(f"FFmpeg a dépassé le délai maximal ({timeout}s).") from exc
    if result.returncode != 0:
        tail = (result.stderr or "").strip().splitlines()[-8:]
        raise PipelineError(f"FFmpeg a échoué (code {result.returncode}) : {' | '.join(tail)[-800:]}")
    return result


def probe_duration(path: Path) -> float:
    binary = shutil.which("ffprobe")
    if not binary:
        raise PipelineError("ffprobe est introuvable dans l'environnement d'exécution.")
    try:
        result = subprocess.run(
            [
                binary,
                "-v",
                "error",
                "-show_entries",
                "format=duration",
                "-of",
                "default=noprint_wrappers=1:nokey=1",
                str(path),
            ],
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            timeout=60,
            check=False,
        )
    except subprocess.TimeoutExpired as exc:
        raise PipelineError("ffprobe a dépassé le délai maximal.") from exc
    if result.returncode != 0:
        raise PipelineError(f"Fichier média illisible ({path.name}) : {sanitize_error(result.stderr, 200)}")
    for line in reversed(result.stdout.strip().splitlines()):
        try:
            duration = float(line.strip())
            if math.isfinite(duration):
                return duration
        except ValueError:
            continue
    raise PipelineError(f"Durée introuvable pour {path.name}.")


def format_srt_time(seconds: float) -> str:
    total_ms = max(0, int(round(seconds * 1000)))
    hours, remainder = divmod(total_ms, 3_600_000)
    minutes, remainder = divmod(remainder, 60_000)
    secs, millis = divmod(remainder, 1000)
    return f"{hours:02d}:{minutes:02d}:{secs:02d},{millis:03d}"


def split_caption_chunks(script: str, max_chars: int) -> list[str]:
    text = re.sub(r"\s+", " ", script).strip()
    if not text:
        return []
    sentences = re.split(r"(?<=[.!?;:])\s+", text)
    chunks: list[str] = []
    for sentence in sentences:
        sentence = sentence.strip()
        if not sentence:
            continue
        if len(sentence) <= max_chars:
            chunks.append(sentence)
            continue
        current = ""
        for word in sentence.split(" "):
            candidate = f"{current} {word}".strip()
            if len(candidate) <= max_chars:
                current = candidate
            else:
                if current:
                    chunks.append(current)
                current = word[:max_chars]
        if current:
            chunks.append(current)
    return chunks or [text[:max_chars]]


def wrap_caption(chunk: str) -> str:
    if len(chunk) <= 34:
        return chunk
    words = chunk.split(" ")
    if len(words) < 2:
        return chunk
    best_index = 1
    best_diff = 10**6
    half = len(chunk) / 2
    running = 0
    for index, word in enumerate(words[:-1]):
        running += len(word) + (1 if index > 0 else 0)
        diff = abs(running - half)
        if diff < best_diff:
            best_diff = diff
            best_index = index + 1
    return " ".join(words[:best_index]) + "\n" + " ".join(words[best_index:])


def write_srt(script: str, audio_duration: float, destination: Path, max_chars: int) -> None:
    chunks = split_caption_chunks(script, max_chars)
    total_chars = sum(max(1, len(chunk)) for chunk in chunks) or 1
    lead_in = 0.15
    available = max(0.8, audio_duration - lead_in)
    cursor = 0.0
    cues: list[str] = []
    for index, chunk in enumerate(chunks):
        share = max(1, len(chunk)) / total_chars
        start = lead_in + cursor
        cursor += available * share
        end = lead_in + cursor
        if index == len(chunks) - 1:
            end = max(end, lead_in + available)
        end = min(max(end, start + 0.25), max(audio_duration, start + 0.25))
        cues.append(
            f"{index + 1}\n{format_srt_time(start)} --> {format_srt_time(end)}\n{wrap_caption(chunk)}\n"
        )
    destination.write_text("\n".join(cues), encoding="utf-8")


def normalize_clip(clip_path: Path, destination: Path, width: int, height: int, duration: float) -> None:
    video_filter = (
        f"scale={width}:{height}:force_original_aspect_ratio=increase,"
        f"crop={width}:{height},setsar=1,fps=30,format=yuv420p"
    )
    run_ffmpeg(
        [
            "-hide_banner",
            "-loglevel",
            "error",
            "-y",
            "-stream_loop",
            "-1",
            "-i",
            str(clip_path),
            "-t",
            f"{duration:.3f}",
            "-an",
            "-vf",
            video_filter,
            "-c:v",
            "libx264",
            "-preset",
            "veryfast",
            "-crf",
            "23",
            "-g",
            "60",
            "-keyint_min",
            "60",
            "-sc_threshold",
            "0",
            "-movflags",
            "+faststart",
            str(destination),
        ],
        timeout=180,
    )


def assemble_video(
    job: dict[str, Any],
    clips: list[dict[str, Any]],
    voice_path: Path,
    audio_duration: float,
    workdir: Path,
) -> Path:
    vertical = job.get("videoFormat") != "horizontal"
    width, height = (1080, 1920) if vertical else (1920, 1080)
    total_duration = audio_duration + TAIL_PAD_SECONDS
    segment_count = max(1, math.ceil(total_duration / SEGMENT_SECONDS) + 1)
    segments_dir = workdir / "segments"
    segments_dir.mkdir(parents=True, exist_ok=True)

    segments: list[Path] = []
    failures: dict[int, int] = {}
    last_error = ""
    clip_cursor = 0
    max_attempts = segment_count * max(1, len(clips)) * 2

    for _ in range(max_attempts):
        if len(segments) >= segment_count:
            break
        clip = clips[clip_cursor % len(clips)]
        clip_cursor += 1
        clip_id = int(clip["id"])
        if failures.get(clip_id, 0) >= 2:
            continue
        destination = segments_dir / f"segment_{len(segments):03d}.mp4"
        try:
            normalize_clip(Path(clip["path"]), destination, width, height, SEGMENT_SECONDS)
            segments.append(destination)
        except PipelineError as exc:
            failures[clip_id] = failures.get(clip_id, 0) + 1
            last_error = str(exc)
            print(f"[AutoCM] Clip {clip_id} ignoré : {sanitize_error(exc, 200)}", file=sys.stderr)
            if destination.exists():
                try:
                    destination.unlink()
                except OSError:
                    pass

    if len(segments) < segment_count:
        raise PipelineError(
            f"Segments vidéo insuffisants ({len(segments)}/{segment_count}). "
            f"Dernière erreur FFmpeg : {sanitize_error(last_error, 500) or 'inconnue'}"
        )

    concat_file = workdir / "concat.txt"
    concat_file.write_text(
        "\n".join(f"file 'segments/{segment.name}'" for segment in segments) + "\n",
        encoding="utf-8",
    )

    srt_max_chars = 58 if vertical else 82
    subtitles_path = workdir / "subtitles.srt"
    write_srt(str(job.get("voiceoverScript") or ""), audio_duration, subtitles_path, srt_max_chars)

    font_size = 14 if vertical else 16
    margin_v = 26 if vertical else 22
    style = (
        f"FontName=DejaVu Sans,FontSize={font_size},PrimaryColour=&H00FFFFFF,"
        f"OutlineColour=&H80000000,BorderStyle=3,Outline=1,Shadow=0,MarginV={margin_v},Alignment=2,Bold=1"
    )
    output_path = workdir / "output.mp4"

    def build_final(burn_subtitles: bool) -> None:
        if output_path.exists():
            output_path.unlink()
        args = [
            "-hide_banner",
            "-loglevel",
            "error",
            "-y",
            "-f",
            "concat",
            "-safe",
            "0",
            "-i",
            "concat.txt",
            "-i",
            str(voice_path),
        ]
        if burn_subtitles:
            args += [
                "-filter_complex",
                f"[0:v]subtitles=subtitles.srt:force_style='{style}'[v]",
                "-map",
                "[v]",
                "-map",
                "1:a:0",
            ]
        else:
            args += ["-map", "0:v:0", "-map", "1:a:0"]
        args += [
            "-af",
            f"apad=pad_dur={TAIL_PAD_SECONDS},aresample=44100",
            "-t",
            f"{total_duration:.3f}",
            "-c:v",
            "libx264",
            "-preset",
            "medium",
            "-crf",
            "21",
            "-pix_fmt",
            "yuv420p",
            "-r",
            "30",
            "-c:a",
            "aac",
            "-b:a",
            "192k",
            "-ac",
            "2",
            "-ar",
            "44100",
            "-movflags",
            "+faststart",
            str(output_path),
        ]
        run_ffmpeg(args, cwd=workdir, timeout=900)

    burn_requested = os.environ.get("BURN_SUBTITLES", "1").strip() != "0"
    burned = False
    if burn_requested:
        try:
            build_final(True)
            burned = True
        except PipelineError as exc:
            print(f"[AutoCM] Sous-titres incrustés indisponibles, repli sans incrustation : {sanitize_error(exc, 220)}", file=sys.stderr)
    if not burned:
        build_final(False)

    if not output_path.exists() or output_path.stat().st_size < 50_000:
        raise PipelineError("Le fichier vidéo final est vide ou anormalement petit.")
    output_duration = probe_duration(output_path)
    if output_duration < 1.0:
        raise PipelineError("La vidéo finale générée est trop courte.")
    print(
        f"[AutoCM] Vidéo assemblée : {width}x{height}, {output_duration:.1f}s, "
        f"{output_path.stat().st_size / 1_048_576:.1f} Mio, sous-titres={'oui' if burned else 'non'}."
    )
    return output_path


# --------------------------------------------------------------------------- #
# YouTube Data API v3 : upload résumable
# --------------------------------------------------------------------------- #


def build_youtube_metadata(job: dict[str, Any]) -> dict[str, Any]:
    title = re.sub(r"\s+", " ", str(job.get("title") or "Vidéo AutoCM")).strip()[:100]
    description = str(job.get("description") or "").strip()[:5000]
    raw_tags = job.get("tags") if isinstance(job.get("tags"), list) else []
    tags: list[str] = []
    total_length = 0
    for item in raw_tags:
        if not isinstance(item, str):
            continue
        tag = item.replace("#", "").strip()
        if not tag or tag in tags:
            continue
        # YouTube limite chaque tag à 100 caractères et l'ensemble à 500 caractères.
        tag = tag[:95]
        if total_length + len(tag) + 1 > 480 or len(tags) >= 15:
            break
        tags.append(tag)
        total_length += len(tag) + 1
    return {
        "snippet": {
            "title": title or "Vidéo AutoCM",
            "description": description,
            "tags": tags,
            "categoryId": YOUTUBE_CATEGORY_ID,
        },
        "status": {
            "privacyStatus": "public",
            "selfDeclaredMadeForKids": False,
        },
    }


def upload_to_youtube(video_path: Path, job: dict[str, Any], access_token: str) -> str:
    size = video_path.stat().st_size
    if size <= 0:
        raise PipelineError("Fichier vidéo vide : upload impossible.")
    metadata = build_youtube_metadata(job)
    init_headers = {
        "Authorization": f"Bearer {access_token}",
        "Content-Type": "application/json; charset=UTF-8",
        "X-Upload-Content-Length": str(size),
        "X-Upload-Content-Type": "video/mp4",
    }
    try:
        init_response = requests.post(
            f"{YOUTUBE_UPLOAD_URL}?uploadType=resumable&part=snippet,status",
            headers=init_headers,
            json=metadata,
            timeout=60,
        )
    except requests.RequestException as exc:
        raise PipelineError(f"Impossible de joindre l'API YouTube pour initier l'upload : {exc}") from exc
    if init_response.status_code not in (200, 201):
        raise PipelineError(f"YouTube a refusé l'initialisation de l'upload ({response_detail(init_response, 700)})")
    upload_url = init_response.headers.get("Location")
    if not upload_url:
        raise PipelineError("YouTube n'a pas renvoyé d'URL d'upload résumable (en-tête Location absent).")

    print(f"[AutoCM] Upload YouTube démarré ({size / 1_048_576:.1f} Mio)…")
    offset = 0
    last_detail = ""
    stalled_attempts = 0
    with open(video_path, "rb") as handle:
        while offset < size:
            handle.seek(offset)
            chunk = handle.read(UPLOAD_CHUNK_BYTES)
            if not chunk:
                break
            end = offset + len(chunk) - 1
            headers = {
                "Authorization": f"Bearer {access_token}",
                "Content-Type": "video/mp4",
                "Content-Length": str(len(chunk)),
                "Content-Range": f"bytes {offset}-{end}/{size}",
            }
            response: requests.Response | None = None
            for attempt in range(1, 4):
                try:
                    response = requests.put(upload_url, headers=headers, data=chunk, timeout=300)
                except requests.RequestException as exc:
                    last_detail = sanitize_error(exc, 240)
                    if attempt < 3:
                        time.sleep(2 * attempt)
                        continue
                    raise PipelineError(f"Réseau interrompu pendant l'upload YouTube : {last_detail}") from exc
                if response.status_code in (200, 201, 308):
                    break
                if response.status_code in (500, 502, 503, 504) and attempt < 3:
                    last_detail = response_detail(response, 300)
                    time.sleep(2 * attempt)
                    continue
                raise PipelineError(f"YouTube a rejeté l'upload ({response_detail(response, 700)})")

            if response is None:
                raise PipelineError(f"Upload YouTube interrompu sans réponse du serveur ({last_detail}).")

            if response.status_code in (200, 201):
                try:
                    payload = response.json()
                except ValueError as exc:
                    raise PipelineError("YouTube a renvoyé une réponse d'upload illisible.") from exc
                video_id = payload.get("id") if isinstance(payload, dict) else None
                if not isinstance(video_id, str) or not video_id:
                    raise PipelineError("YouTube n'a pas renvoyé d'identifiant de vidéo.")
                print(f"[AutoCM] Vidéo publiée sur YouTube : {video_id}")
                return video_id

            if response.status_code == 308:
                # 308 « Resume Incomplete » : l'en-tête Range indique le dernier octet reçu.
                # Sans en-tête Range, YouTube n'a rien conservé : on renvoie le même bloc.
                range_header = response.headers.get("Range") or ""
                match = re.search(r"bytes=\d+-(\d+)", range_header)
                next_offset = int(match.group(1)) + 1 if match else offset
                if next_offset <= offset:
                    stalled_attempts += 1
                    if stalled_attempts >= 4:
                        raise PipelineError(
                            "YouTube n'a pas progressé pendant l'upload (réponse 308 sans octets confirmés)."
                        )
                    time.sleep(2 * stalled_attempts)
                else:
                    stalled_attempts = 0
                offset = min(next_offset, size)
                continue

            raise PipelineError(f"Réponse YouTube inattendue pendant l'upload (HTTP {response.status_code}).")

    raise PipelineError("Upload YouTube incomplet : YouTube n'a pas confirmé la réception de la dernière partie.")


# --------------------------------------------------------------------------- #
# Point d'entrée
# --------------------------------------------------------------------------- #


def print_json(payload: dict[str, Any]) -> None:
    print(json.dumps(payload, ensure_ascii=False))


def main() -> int:
    workdir = Path(tempfile.mkdtemp(prefix="autocm-pipeline-"))
    client: AutoCMClient | None = None
    uploaded_video_id: str | None = None
    job_loaded = False
    try:
        app_url = env_required("APP_URL")
        cron_secret = env_required("CRON_SECRET")
        pixabay_api_key = env_required("PIXABAY_API_KEY")
        job_id = env_required("JOB_ID")
        workflow_run_url = os.environ.get("GITHUB_RUN_URL") or os.environ.get("WORKFLOW_RUN_URL") or None

        client = AutoCMClient(app_url, cron_secret, job_id, workflow_run_url)
        job = client.fetch_job()
        job_loaded = True
        print(f"[AutoCM] Tâche {job_id} récupérée : « {job.get('title')} » ({job.get('videoFormat')}).")
        client.callback("generating", critical=False)

        clips_dir = workdir / "clips"
        clips_dir.mkdir(parents=True, exist_ok=True)
        voice_path = synthesize_voice(job, workdir)
        audio_duration = probe_duration(voice_path)
        if audio_duration < 3.0:
            raise PipelineError(f"Voix off trop courte ({audio_duration:.1f}s) pour produire une vidéo.")
        print(f"[AutoCM] Durée de la voix off : {audio_duration:.1f}s.")

        clips = download_pixabay_clips(job, clips_dir, pixabay_api_key)
        video_path = assemble_video(job, clips, voice_path, audio_duration, workdir)

        token_payload = client.fetch_youtube_token()
        access_token = str(token_payload["accessToken"])
        uploaded_video_id = upload_to_youtube(video_path, job, access_token)
        youtube_url = f"https://www.youtube.com/watch?v={uploaded_video_id}"

        client.callback("published", critical=True, youtubeVideoId=uploaded_video_id)
        print_json({"ok": True, "jobId": job_id, "videoId": uploaded_video_id, "youtubeUrl": youtube_url})
        return 0
    except Exception as exc:  # noqa: BLE001 — tout échec doit être remonté dans AutoCM
        message = sanitize_error(exc, 1800)
        print(f"[AutoCM] ERREUR : {message}", file=sys.stderr)
        if client is not None and job_loaded:
            if uploaded_video_id:
                # La vidéo est déjà en ligne sur YouTube : ne jamais marquer la tâche en échec,
                # on retente uniquement le callback « published ».
                for retry in range(1, 5):
                    if client.callback("published", critical=False, youtubeVideoId=uploaded_video_id):
                        break
                    if retry < 4:
                        time.sleep(3 * retry)
            else:
                client.callback("failed", critical=False, errorMessage=message)
        return 1
    finally:
        shutil.rmtree(workdir, ignore_errors=True)


if __name__ == "__main__":
    sys.exit(main())
