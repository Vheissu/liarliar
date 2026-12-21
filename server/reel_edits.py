"""Small, per-analysis reel settings. Scores and video are rebuilt on export."""

import json
from pathlib import Path
from typing import Annotated, Literal

from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, Field, FiniteFloat, model_validator

from .reel import FPS, MAX_CLIP_FRAMES
from .settings import save


class Cut(BaseModel):
    model_config = ConfigDict(strict=True, extra="forbid")
    lead: int = Field(ge=0)
    frames: int = Field(ge=FPS, le=MAX_CLIP_FRAMES)

    @model_validator(mode="after")
    def contains_peak(self):
        if self.lead >= self.frames:
            raise ValueError("Keep the peak in the clip.")
        return self


class Edit(BaseModel):
    model_config = ConfigDict(strict=True, extra="forbid")
    peak: Annotated[FiniteFloat, Field(ge=0)]
    selected: bool
    cut: Cut | None


CustomId = Annotated[str, Field(pattern=r"^[a-zA-Z0-9_-]{1,64}$")]
ClipKey = CustomId | Annotated[FiniteFloat, Field(ge=0)]


class CustomHighlight(BaseModel):
    model_config = ConfigDict(strict=True, extra="forbid", str_strip_whitespace=True)
    id: CustomId
    part: Literal["Earlier", "Later"] | None = None
    startFrame: int = Field(ge=0)
    frames: int = Field(ge=FPS, le=MAX_CLIP_FRAMES)
    title: str = Field(min_length=1, max_length=80)
    selected: bool


class ReelEdits(BaseModel):
    model_config = ConfigDict(strict=True, extra="forbid")
    vertical: bool = False
    separate: bool = False
    windowSeconds: Literal[0, 2, 4] = 2
    clips: list[Edit] = Field(default_factory=list)
    custom: list[CustomHighlight] = Field(default_factory=list)
    # String IDs identify custom clips. Numbers identify suggested peaks.
    order: list[ClipKey] = Field(default_factory=list)


class ReelUpdate(ReelEdits):
    clips: list[Edit] = Field(max_length=5)

    @model_validator(mode="after")
    def valid_selection(self):
        # An empty custom list explicitly removes the last manual highlight.
        if not self.clips and "custom" not in self.model_fields_set:
            raise ValueError("Missing highlight edits.")
        if len({c.id for c in self.custom}) != len(self.custom):
            raise ValueError("Duplicate highlight ID.")
        if len(set(self.order)) != len(self.order):
            raise ValueError("Duplicate clip in reel order.")
        return self


def read_edits(path: Path):
    if not path.exists():
        return ReelEdits()
    try:
        return ReelEdits.model_validate_json(path.read_bytes())
    except (ValueError, OSError) as exc:
        raise HTTPException(409, "Couldn’t read saved highlight edits.") from exc


def update_edits(path: Path, report: Path, update: ReelUpdate):
    duration = json.loads(report.read_text())["duration"]
    # Different focus and window settings can hide previously edited peaks.
    # Update only the peaks shown in the picker, including explicit resets.
    previous = read_edits(path)
    for item in update.custom:
        if item.startFrame + item.frames > duration * FPS + 1e-6:
            raise HTTPException(422, "Highlight timing falls outside the video.")
    clips = {clip.peak: clip for clip in previous.clips}
    for edit in update.clips:
        cut = edit.cut
        if edit.peak >= duration or (
            cut
            and (
                edit.peak - cut.lead / FPS < -1e-6
                or edit.peak + (cut.frames - cut.lead) / FPS > duration + 1e-6
            )
        ):
            raise HTTPException(422, "Highlight timing falls outside the video.")
        clips[edit.peak] = edit
    settings = update.model_dump()
    if "custom" not in update.model_fields_set:
        settings["custom"] = [item.model_dump() for item in previous.custom]
    settings["clips"] = [clip.model_dump() for clip in clips.values()]
    known = set(clips) | {item["id"] for item in settings["custom"]}
    if "order" not in update.model_fields_set:
        settings["order"] = [key for key in previous.order if key in known]
    elif not known.issuperset(update.order):
        raise HTTPException(422, "Unknown highlight in reel order.")
    try:
        save(path, settings)
    except OSError as exc:
        raise HTTPException(500, "Couldn’t save highlight edits.") from exc
