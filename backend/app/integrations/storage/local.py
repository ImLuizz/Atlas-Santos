import asyncio
from pathlib import Path


class DiskPhotoStorage:
    def __init__(self, root: str):
        self.root = Path(root).resolve()

    def path(self, key: str) -> Path:
        path = (self.root / key).resolve()
        if not path.is_relative_to(self.root) or path == self.root:
            raise ValueError("Chave de armazenamento inválida.")
        return path

    async def put(self, key: str, content: bytes):
        path = self.path(key)
        await asyncio.to_thread(path.parent.mkdir, parents=True, exist_ok=True)
        await asyncio.to_thread(path.write_bytes, content)

    async def get(self, key: str):
        try:
            return await asyncio.to_thread(self.path(key).read_bytes)
        except FileNotFoundError:
            return None

    async def check_object_exists(self, key: str) -> bool:
        return await asyncio.to_thread(self.path(key).is_file)

    async def delete_object(self, key: str):
        await asyncio.to_thread(self.path(key).unlink, missing_ok=True)
