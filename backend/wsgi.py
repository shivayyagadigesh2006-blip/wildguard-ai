from __future__ import annotations

if __package__:
    from .app import create_app
else:
    from app import create_app

app = create_app()
