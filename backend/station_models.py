"""Validated, portable job definitions. No arbitrary shell or executable tools."""

from datetime import UTC, datetime, timedelta
from typing import Literal
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Schedule(Strict):
    kind: Literal["manual", "interval", "daily"] = "manual"
    minutes: int = Field(default=60, ge=5, le=10080)
    time: str = Field(default="17:00", pattern=r"^(?:[01]\d|2[0-3]):[0-5]\d$")
    timezone: str = "America/New_York"

    @field_validator("timezone")
    @classmethod
    def valid_zone(cls, value):
        try:
            ZoneInfo(value)
        except (ZoneInfoNotFoundError, ValueError) as exc:
            raise ValueError(
                "Choose a valid IANA timezone, such as America/New_York."
            ) from exc
        return value


def next_due(schedule, after=None):
    s = Schedule.model_validate(schedule)
    after = after or datetime.now(UTC)
    if s.kind == "manual":
        return None
    if s.kind == "interval":
        return (after + timedelta(minutes=s.minutes)).isoformat()
    zone = ZoneInfo(s.timezone)
    local = after.astimezone(zone)
    hour, minute = map(int, s.time.split(":"))
    for offset in range(3):
        day = local.date() + timedelta(days=offset)
        candidate = datetime(
            day.year, day.month, day.day, hour, minute, tzinfo=zone, fold=0
        )
        # Spring-forward: use the first valid local minute at/after the requested time.
        for _ in range(181):
            utc = candidate.astimezone(UTC)
            if utc.astimezone(zone).replace(tzinfo=None) == candidate.replace(
                tzinfo=None
            ):
                break
            candidate += timedelta(minutes=1)
        if utc > after:
            return utc.isoformat()
    raise ValueError("Unable to calculate next scheduled run.")


class ConnectionInput(Strict):
    name: str = Field(min_length=1, max_length=80)
    root_id: str = Field(min_length=1, max_length=80)
    folder: str = Field(default="", max_length=400)
    kind: Literal["folder", "archive"] = "folder"


class ProfileInput(Strict):
    name: str = Field(min_length=1, max_length=80)
    provider: Literal["anthropic", "openai", "ollama"]
    model: str = Field(min_length=1, max_length=160)
    api_key: str = Field(default="", max_length=500)
    workspace_header: str = Field(default="", max_length=160)

    @field_validator("name", "model", "workspace_header", "api_key")
    @classmethod
    def plain_value(cls, value):
        if "\n" in value or "\r" in value:
            raise ValueError("This field must be a single line.")
        return value.strip()


class AgentInput(Strict):
    name: str = Field(min_length=1, max_length=80)
    workspace_id: str = Field(min_length=1, max_length=80)
    recipe: Literal["archive", "orders", "briefing"]
    instructions: str = Field(min_length=1, max_length=4000)
    source_id: str = Field(min_length=1, max_length=80)
    destination_id: str = Field(default="", max_length=80)
    profile_id: str = Field(default="", max_length=80)
    cloud_allowed: bool = False
    enabled: bool = False
    schedule: Schedule = Field(default_factory=Schedule)

    @model_validator(mode="after")
    def required_tools(self):
        if not self.name.strip() or not self.instructions.strip():
            raise ValueError("Give the agent a name and instructions.")
        if self.recipe == "archive" and not self.destination_id:
            raise ValueError("Choose an archive destination.")
        if self.recipe == "briefing" and not self.profile_id:
            raise ValueError("A folder briefing needs a model profile.")
        return self


class RunInput(Strict):
    report_date: str = Field(default="", pattern=r"^(?:\d{4}-\d{2}-\d{2})?$")

    @field_validator("report_date")
    @classmethod
    def date_value(cls, value):
        if value:
            datetime.strptime(value, "%Y-%m-%d")
        return value


class ReviewLine(Strict):
    id: str = Field(max_length=80)
    include: bool = True
    order_id: str = Field(default="", max_length=120)
    line_id: str = Field(default="", max_length=120)
    date: str = Field(default="", max_length=40)
    customer: str = Field(default="", max_length=200)
    item: str = Field(default="", max_length=300)
    quantity: str = Field(default="", max_length=30)
    unit_price: str = Field(default="", max_length=30)
    currency: str = Field(default="USD", max_length=3)


class ReviewInput(Strict):
    lines: list[ReviewLine] = Field(max_length=1000)
