use std::convert::Infallible;
use std::time::Duration;

use axum::extract::{Path, Query, State};
use axum::http::{header, StatusCode};
use axum::response::sse::{Event, KeepAlive, Sse};
use axum::response::{Html, IntoResponse, Response};
use axum::routing::{delete, get, post};
use axum::{Json, Router};
use futures_util::stream::Stream;
use serde::Deserialize;
use serde_json::json;
use tokio_stream::wrappers::BroadcastStream;
use tokio_stream::StreamExt;
use tower_http::cors::CorsLayer;

use crate::gallery;
use crate::jobs::JobManager;
use crate::mflux::GenerateRequest;

const INDEX_HTML: &str = include_str!("../web/index.html");
const STYLES_CSS: &str = include_str!("../web/styles.css");
const APP_JS: &str = include_str!("../web/app.js");

#[derive(Deserialize)]
struct GalleryQuery {
    offset: Option<usize>,
    limit: Option<usize>,
}

pub fn create_router(manager: JobManager) -> Router {
    Router::new()
        // Static UI assets
        .route("/", get(serve_index))
        .route("/styles.css", get(serve_styles))
        .route("/app.js", get(serve_app_js))
        // API endpoints
        .route("/api/health", get(health))
        .route("/api/capabilities", get(get_capabilities))
        .route("/api/capabilities/refresh", post(refresh_capabilities))
        .route("/api/generate", post(submit_generation))
        .route("/api/jobs", get(list_jobs))
        .route("/api/jobs/{id}", get(get_job))
        .route("/api/jobs/{id}/cancel", post(cancel_job))
        .route("/api/events", get(sse_events))
        .route("/api/gallery", get(list_gallery))
        .route("/api/gallery/{id}", delete(delete_gallery_item))
        .route("/api/images/{filename}", get(serve_image))
        .route("/api/thumbs/{filename}", get(serve_thumbnail))
        .layer(CorsLayer::permissive())
        .with_state(manager)
}

async fn serve_index() -> Html<&'static str> {
    Html(INDEX_HTML)
}

async fn serve_styles() -> impl IntoResponse {
    (
        [(header::CONTENT_TYPE, "text/css; charset=utf-8")],
        STYLES_CSS,
    )
}

async fn serve_app_js() -> impl IntoResponse {
    (
        [(header::CONTENT_TYPE, "application/javascript; charset=utf-8")],
        APP_JS,
    )
}

async fn health(State(manager): State<JobManager>) -> impl IntoResponse {
    let caps = manager.get_capabilities().await;
    let (running, queued) = manager.active_counts().await;
    let t2i_count = caps
        .commands
        .iter()
        .filter(|c| c.category == "text-to-image")
        .count();

    Json(json!({
        "status": "ok",
        "mflux_version": caps.mflux_version,
        "mflux_dir": manager.config.mflux_dir,
        "output_dir": manager.config.output_dir,
        "total_commands": caps.commands.len(),
        "text_to_image_commands": t2i_count,
        "running_jobs": running,
        "queued_jobs": queued,
    }))
}

async fn get_capabilities(State(manager): State<JobManager>) -> impl IntoResponse {
    let caps = manager.get_capabilities().await;
    Json(caps)
}

async fn refresh_capabilities(State(manager): State<JobManager>) -> Response {
    match manager.refresh_capabilities().await {
        Ok(caps) => Json(caps).into_response(),
        Err(err) => api_error(StatusCode::INTERNAL_SERVER_ERROR, err.to_string()),
    }
}

async fn submit_generation(
    State(manager): State<JobManager>,
    Json(req): Json<GenerateRequest>,
) -> Response {
    match manager.submit(req).await {
        Ok(job) => (StatusCode::ACCEPTED, Json(job)).into_response(),
        Err(err) => api_error(StatusCode::BAD_REQUEST, err.to_string()),
    }
}

async fn list_jobs(State(manager): State<JobManager>) -> impl IntoResponse {
    Json(manager.list_jobs().await)
}

async fn get_job(State(manager): State<JobManager>, Path(id): Path<String>) -> Response {
    match manager.get_job(&id).await {
        Some(job) => Json(job).into_response(),
        None => api_error(StatusCode::NOT_FOUND, format!("job {id} not found")),
    }
}

async fn cancel_job(State(manager): State<JobManager>, Path(id): Path<String>) -> Response {
    match manager.cancel(&id).await {
        Ok(Some(job)) => Json(job).into_response(),
        Ok(None) => api_error(StatusCode::NOT_FOUND, format!("job {id} not found")),
        Err(err) => api_error(StatusCode::INTERNAL_SERVER_ERROR, err.to_string()),
    }
}

async fn sse_events(
    State(manager): State<JobManager>,
) -> Sse<impl Stream<Item = Result<Event, Infallible>>> {
    let rx = manager.subscribe();
    let stream = BroadcastStream::new(rx).filter_map(|msg| match msg {
        Ok(event) => serde_json::to_string(&event)
            .ok()
            .map(|data| Ok(Event::default().data(data))),
        Err(_) => None,
    });

    Sse::new(stream).keep_alive(
        KeepAlive::new()
            .interval(Duration::from_secs(15))
            .text("keepalive"),
    )
}

async fn list_gallery(
    State(manager): State<JobManager>,
    Query(q): Query<GalleryQuery>,
) -> impl IntoResponse {
    let items = manager.gallery.list(q.offset, q.limit).await;
    Json(items)
}

async fn delete_gallery_item(
    State(manager): State<JobManager>,
    Path(id): Path<String>,
) -> Response {
    match manager.gallery.delete(&id).await {
        Ok(true) => Json(json!({ "deleted": id })).into_response(),
        Ok(false) => api_error(StatusCode::NOT_FOUND, format!("gallery item {id} not found")),
        Err(err) => api_error(StatusCode::BAD_REQUEST, err.to_string()),
    }
}

async fn serve_image(
    State(manager): State<JobManager>,
    Path(filename): Path<String>,
) -> Response {
    let Ok(safe_name) = gallery::sanitize_filename(&filename) else {
        return api_error(StatusCode::BAD_REQUEST, "invalid filename".to_string());
    };
    let path = manager.gallery.output_dir().join(safe_name);
    let Ok(bytes) = tokio::fs::read(&path).await else {
        return api_error(StatusCode::NOT_FOUND, "image not found".to_string());
    };

    let content_type = match path
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase())
        .as_deref()
    {
        Some("jpg") | Some("jpeg") => "image/jpeg",
        Some("webp") => "image/webp",
        _ => "image/png",
    };

    (
        [
            (header::CONTENT_TYPE, content_type),
            (header::CACHE_CONTROL, "public, max-age=31536000, immutable"),
        ],
        bytes,
    )
        .into_response()
}

async fn serve_thumbnail(
    State(manager): State<JobManager>,
    Path(filename): Path<String>,
) -> Response {
    match manager.gallery.get_or_create_thumbnail(&filename).await {
        Ok(bytes) => (
            [
                (header::CONTENT_TYPE, "image/jpeg"),
                (header::CACHE_CONTROL, "public, max-age=31536000, immutable"),
            ],
            bytes,
        )
            .into_response(),
        Err(_) => serve_image(State(manager), Path(filename)).await,
    }
}

fn api_error(status: StatusCode, message: String) -> Response {
    (status, Json(json!({ "error": message }))).into_response()
}
