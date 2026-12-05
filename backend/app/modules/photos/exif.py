from datetime import UTC, datetime
from math import isfinite
from struct import error as StructError
from zoneinfo import ZoneInfo

from PIL import ExifTags, Image

EXIF_ERRORS = (OSError, ValueError, TypeError, SyntaxError, IndexError, StructError)
TRIP_TIMEZONE = ZoneInfo("America/Sao_Paulo")


def as_capture_utc(value: datetime) -> datetime:
    if value.utcoffset() is None:
        value = value.replace(tzinfo=TRIP_TIMEZONE)
    return value.astimezone(UTC)


def exif_number(value: object) -> float | None:
    try:
        return float(value)  # type: ignore[arg-type]
    except (OverflowError, TypeError, ValueError, ZeroDivisionError):
        return None


def gps_coordinate(
    values: object, ref: object, positive: str, negative: str, limit: int
) -> float | None:
    if isinstance(ref, bytes):
        ref = ref.decode("ascii", errors="ignore").rstrip("\0")
    if ref not in (positive, negative) or not isinstance(values, tuple | list):
        return None
    if len(values) != 3:
        return None
    degrees, minutes, seconds = map(exif_number, values)
    if degrees is None or minutes is None or seconds is None:
        return None
    if not (0 <= minutes < 60 and 0 <= seconds < 60):
        return None
    coordinate = degrees + minutes / 60 + seconds / 3600
    if not isfinite(coordinate) or not 0 <= coordinate <= limit:
        return None
    return -coordinate if ref == negative else coordinate


def exif_gps(exif: Image.Exif) -> tuple[float | None, float | None]:
    try:
        gps = exif.get_ifd(ExifTags.IFD.GPSInfo)
    except EXIF_ERRORS:
        return None, None
    latitude = gps_coordinate(gps.get(2), gps.get(1), "N", "S", 90)
    longitude = gps_coordinate(gps.get(4), gps.get(3), "E", "W", 180)
    if latitude is None or longitude is None:
        return None, None
    return latitude, longitude


def exif_capture_time(exif: Image.Exif, *, legacy: bool = False) -> datetime | None:
    try:
        camera = exif.get_ifd(ExifTags.IFD.Exif)
    except EXIF_ERRORS:
        camera = {}
    for tag, offset_tag in ((36867, 36881), (36868, 36882), (306, 36880)):
        raw = camera.get(tag) or exif.get(tag)
        if not isinstance(raw, str):
            continue
        try:
            value = datetime.strptime(raw.strip("\0 "), "%Y:%m:%d %H:%M:%S")
        except ValueError:
            continue
        if legacy:
            return value.replace(tzinfo=UTC)
        offset = camera.get(offset_tag) or exif.get(offset_tag)
        if isinstance(offset, str):
            try:
                return datetime.strptime(
                    raw.strip("\0 ") + offset.strip("\0 "), "%Y:%m:%d %H:%M:%S%z"
                ).astimezone(UTC)
            except ValueError:
                pass
        return as_capture_utc(value)
    return None
