"""FastAPI entrypoint (`app.main:app`) exposing QEMS v7 APIs alongside the active web runtime."""

from app.config import settings

try:
    from fastapi import FastAPI
    from fastapi.middleware.cors import CORSMiddleware
    from app.routers import evidence, health, nd30, physical_storage

    app = FastAPI(
        title=settings.app_name,
        version=settings.app_version,
        description=(
            "Điểm khởi chạy Python chuẩn `app.main:app` cho phân hệ Soạn thảo minh chứng "
            "(NĐ 30/2020/NĐ-CP) và Kho vật lý. Giao diện React/Vite/Express hiện tại vẫn "
            "chạy nguyên vẹn qua `run.cmd` / `run.bat` (cổng 8003)."
        ),
        openapi_url="/api/openapi.json",
    )
    app.add_middleware(
        CORSMiddleware,
        allow_origins=[f"http://localhost:{settings.port}", f"http://127.0.0.1:{settings.port}"],
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
        allow_headers=["Authorization", "Content-Type"],
    )
    app.include_router(health.router)
    app.include_router(evidence.router, prefix="/api/v1/evidence", tags=["Evidence"])
    app.include_router(nd30.router, prefix="/api/v1/nd30", tags=["ND30"])
    app.include_router(
        physical_storage.router,
        prefix="/api/physical-storage",
        tags=["Physical Storage"],
    )
except ImportError:  # Allow structure/unit checks even when optional FastAPI is not installed
    app = None  # type: ignore
