import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, model_validator


class StrictInput(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class GoogleLogin(StrictInput):
    credential: str = Field(min_length=1, max_length=8192, repr=False)


class VisionInput(StrictInput):
    vision: str = Field(min_length=1, max_length=4000)
    annual_direction: str = Field(default="", max_length=2000)
    reason: str = Field(default="", max_length=2000)


class VisionOutput(VisionInput):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    revision: int
    created_at: datetime
    updated_at: datetime


class VisionPatch(StrictInput):
    vision: str | None = Field(default=None, min_length=1, max_length=4000)
    annual_direction: str | None = Field(default=None, max_length=2000)
    reason: str | None = Field(default=None, max_length=2000)

    @model_validator(mode="after")
    def require_non_null_changes(self):
        if not self.model_fields_set or any(
            getattr(self, field) is None for field in self.model_fields_set
        ):
            raise ValueError("Supply at least one non-null field")
        return self


class RevisionOutput(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    revision: int
    vision: str
    annual_direction: str
    reason: str
    archived_at: datetime | None
    recorded_at: datetime
