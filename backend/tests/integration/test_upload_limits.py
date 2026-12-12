from io import BytesIO

import pytest
from app.core.config import settings
from app.modules.photos.service import MAX_IMAGE_SIZE, read_photo
from fastapi import HTTPException
from PIL import Image


def test_dimensions_checked_before_decoding(monkeypatch):
    data = BytesIO()
    Image.new("RGB", (10, 10)).save(data, format="PNG")
    monkeypatch.setattr(settings, "MAX_UPLOAD_PIXELS", 99)
    with pytest.raises(HTTPException) as error:
        read_photo(data.getvalue())
    assert error.value.status_code == 413


def test_high_resolution_phone_jpeg():
    data = BytesIO()
    with Image.new("L", (4592, 8160)) as phone:
        phone.save(data, format="JPEG")
    _, preview = read_photo(data.getvalue())
    with Image.open(BytesIO(preview)) as image:
        assert max(image.size) == 2560
        assert not image.getexif()


async def test_multipart_limits_before_login(async_client):
    size = MAX_IMAGE_SIZE + 65537
    headers = {"Content-Type": "multipart/form-data; boundary=x"}
    response = await async_client.post(
        "/api/v1/photos", headers={**headers, "Content-Length": str(size)}
    )
    assert response.status_code == 413

    async def chunks():
        yield (
            b"--x\r\nContent-Disposition: form-data; "
            b'name="file"; filename="a.jpg"\r\n\r\n'
        )
        for _ in range(size // 65536 + 1):
            yield b"x" * 65536

    response = await async_client.post(
        "/api/v1/photos", headers=headers, content=chunks()
    )
    assert response.status_code == 413
