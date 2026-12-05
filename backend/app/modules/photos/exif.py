from datetime import UTC, datetime
from math import isfinite
from struct import error as StructError

from PIL import ExifTags, Image

EXIF_ERRORS = (OSError, ValueError, TypeError, SyntaxError, IndexError, StructError)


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


def exif_capture_time(exif: Image.Exif) -> datetime | None:
    try:
        camera = exif.get_ifd(ExifTags.IFD.Exif)
    except EXIF_ERRORS:
        camera = {}
    for raw in (
        camera.get(36867),
        exif.get(36867),
        camera.get(36868),
        exif.get(36868),
        exif.get(306),
    ):
        if isinstance(raw, str):
            try:
                return datetime.strptime(raw, "%Y:%m:%d %H:%M:%S").replace(tzinfo=UTC)
            except ValueError:
                continue
    return None
