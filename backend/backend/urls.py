"""
URL configuration for backend project.
Serves Django REST API (/api/), Admin (/admin/), Media (/media/),
and the compiled React PWA (frontend/build/) for unified HTTPS & Cloud deployment.
"""
import mimetypes
from pathlib import Path
from django.contrib import admin
from django.urls import path, include, re_path
from django.conf import settings
from django.conf.urls.static import static
from django.http import FileResponse, Http404, HttpResponse


def serve_frontend_asset(request, asset_path=""):
    """
    Serves compiled React PWA assets and SPA index.html from frontend/build/.
    Works seamlessly under Daphne (ASGI) on both Render/Railway and HTTPS tunnels.
    """
    build_dir = Path(settings.FRONTEND_BUILD_DIR).resolve()
    if not build_dir.exists():
        return HttpResponse(
            "FishLedger frontend build not found. Run 'npm run build' in frontend/.",
            status=503,
            content_type="text/plain",
        )

    rel = (asset_path or "").lstrip("/")
    if rel:
        candidate = (build_dir / rel).resolve()
        # Prevent path traversal outside build_dir
        if str(candidate).startswith(str(build_dir)) and candidate.is_file():
            ctype, _ = mimetypes.guess_type(str(candidate))
            resp = FileResponse(open(candidate, "rb"), content_type=ctype or "application/octet-stream")
            if rel.startswith("static/"):
                resp["Cache-Control"] = "public, max-age=31536000, immutable"
            elif rel == "service-worker.js":
                resp["Cache-Control"] = "no-cache"
            return resp
        # Missing static/asset file should return 404 rather than HTML
        if rel.startswith(("static/", "fish/", "carousell/", "logo/")):
            raise Http404("Asset not found")

    index_file = build_dir / "index.html"
    if not index_file.is_file():
        raise Http404("index.html not found")
    resp = FileResponse(open(index_file, "rb"), content_type="text/html; charset=utf-8")
    resp["Cache-Control"] = "no-cache"
    return resp


urlpatterns = [
    path('admin/', admin.site.urls),
    path('api/', include('api.urls')),
] + static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT) + [
    re_path(r'^(?P<asset_path>(?!api/|admin/|ws/|media/).*)$', serve_frontend_asset),
]
