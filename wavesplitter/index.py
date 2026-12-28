import io
import re
import os
import tempfile
import zipfile
from pathlib import Path
from typing import Any, Literal
from urllib.parse import quote

from audio_separator.separator import Separator
from fastapi import FastAPI, File, Form, HTTPException, Query, UploadFile
from fastapi.responses import StreamingResponse
from fastapi.staticfiles import StaticFiles

app = FastAPI(
    title="Wavesplitter API",
    description="Audio source separation API powered by audio-separator.",
    version="0.1.0",
)

VIP_PATTERN = re.compile(r"vip", re.IGNORECASE)
def _get_suggested_models() -> list[str]:
    sep = Separator()
    models = sep.list_supported_model_files()
    suggested: list[str] = []
    for items in models.values():
        for name, info in items.items():
            filename = info.get("filename", "")
            if filename and not (VIP_PATTERN.search(filename) or VIP_PATTERN.search(name)):
                suggested.append(filename)
    return suggested


SUGGESTED_MODELS = _get_suggested_models()


@app.get("/health")
def health() -> dict[str, str]:
    """Health check endpoint."""
    return {"status": "ok"}


@app.get("/models")
def list_models(
    arch: str | None = Query(default=None, description="Filter models by architecture name"),
) -> dict[str, Any]:
    """List supported audio-separator model files grouped by architecture."""
    sep = Separator(model_file_dir=os.path.expanduser("~/.asep-models"))
    models = sep.list_supported_model_files()

    if arch is not None:
        if arch not in models:
            raise HTTPException(
                status_code=404,
                detail=f"Architecture '{arch}' not found. Available: {list(models.keys())}",
            )
        return {arch: models[arch]}

    return models


@app.get("/models/available")
def list_available_models() -> list[str]:
    """List supported non-VIP audio-separator model filenames."""
    return SUGGESTED_MODELS


@app.post("/separate")
async def separate_audio(
    file: UploadFile = File(..., description="Audio file to separate"),
    model_filename: str | None = Form(
        default=None,
        description="Optional non-VIP model filename from /models/available (uses audio-separator default if omitted)",
    ),
    output_format: Literal["wav", "mp3", "flac"] = Form(
        default="wav",
        description="Output audio format",
    ),
) -> StreamingResponse:
    """Separate an uploaded audio file into stems and return them as a ZIP archive."""
    if not file.filename:
        raise HTTPException(status_code=400, detail="Uploaded file must have a filename.")
    if model_filename and model_filename not in SUGGESTED_MODELS:
        raise HTTPException(status_code=422, detail="Unsupported or VIP model filename.")

    with tempfile.TemporaryDirectory() as tmp_dir:
        tmp_path = Path(tmp_dir)
        input_path = tmp_path / Path(file.filename).name
        output_dir = tmp_path / "output"
        output_dir.mkdir(parents=True, exist_ok=True)

        content = await file.read()
        input_path.write_bytes(content)

        sep = Separator(
            output_dir=str(output_dir),
            output_format=output_format,
        )
        if model_filename:
            sep.load_model(model_filename=model_filename)
        else:
            sep.load_model()

        output_files = sep.separate(str(input_path))

        zip_buffer = io.BytesIO()
        with zipfile.ZipFile(zip_buffer, "w", zipfile.ZIP_DEFLATED) as zf:
            for out_file in output_files:
                out_path = Path(out_file)
                if not out_path.is_absolute():
                    out_path = output_dir / out_path
                if out_path.exists():
                    zf.write(out_path, arcname=out_path.name)

        zip_buffer.seek(0)
        encoded_name = quote(f"{input_path.stem}_stems.zip")
        return StreamingResponse(
            zip_buffer,
            media_type="application/zip",
            headers={
                "Content-Disposition": f"attachment; filename=\"stems.zip\"; filename*=UTF-8''{encoded_name}"
            },
        )


app.mount(
    "/",
    StaticFiles(directory=Path(__file__).parent / "public", html=True),
    name="public",
)


def main() -> None:
    """Run the Wavesplitter FastAPI server."""
    import uvicorn

    uvicorn.run(app, host="0.0.0.0", port=8157)


if __name__ == "__main__":
    main()
