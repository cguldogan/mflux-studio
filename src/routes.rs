use std::convert::Infallible;
use std::time::Duration;

use axum::extract::{Path, Query, State};
use axum::http::{header, StatusCode};
use axum::response::sse::{Event, KeepAlive, Sse};
use axum::response::{Html, IntoResponse, Response};
use axum::routing::{delete, get, patch, post};
use axum::{Json, Router};
use futures_util::stream::Stream;
use serde::Deserialize;
use serde_json::json;
use tokio_stream::wrappers::BroadcastStream;
use tokio_stream::StreamExt;
use tower_http::cors::CorsLayer;

use crate::gallery::DEFAULT_PROJECT_ID;
use crate::jobs::JobManager;
use crate::mflux::GenerateRequest;

const INDEX_HTML: &str = include_str!("../web/index.html");
const STYLES_CSS: &str = include_str!("../web/styles.css");
const APP_JS: &str = include_str!("../web/app.js");
const FAVICON_PNG: &[u8] = include_bytes!("../web/favicon.png");

#[derive(Deserialize)]
struct GalleryQuery {
    project: Option<String>,
    offset: Option<usize>,
    limit: Option<usize>,
}

#[derive(Deserialize)]
struct ProjectParam {
    project: Option<String>,
}

#[derive(Deserialize)]
struct ProjectNameBody {
    name: String,
}

#[derive(Deserialize)]
struct MoveItemBody {
    from_project: Option<String>,
    target_project: String,
}

#[derive(Deserialize)]
struct BatchGenerateBody {
    requests: Vec<GenerateRequest>,
}

pub fn create_router(manager: JobManager) -> Router {
    Router::new()
        // Static UI assets
        .route("/", get(serve_index))
        .route("/styles.css", get(serve_styles))
        .route("/app.js", get(serve_app_js))
        .route("/favicon.png", get(serve_favicon))
        .route("/favicon.ico", get(serve_favicon))
        // API endpoints
        .route("/api/health", get(health))
        .route("/api/capabilities", get(get_capabilities))
        .route("/api/capabilities/refresh", post(refresh_capabilities))
        .route("/api/projects", get(list_projects).post(create_project))
        .route(
            "/api/projects/{id}",
            patch(rename_project).delete(delete_project),
        )
        .route("/api/projects/{id}/images", delete(clear_project))
        .route("/api/generate", post(submit_generation))
        .route("/api/generate/batch", post(submit_batch_generation))
        .route("/api/jobs", get(list_jobs))
        .route("/api/jobs/cancel-all", post(cancel_all_jobs))
        .route("/api/jobs/{id}", get(get_job))
        .route("/api/jobs/{id}/cancel", post(cancel_job))
        .route("/api/events", get(sse_events))
        .route("/api/gallery", get(list_gallery))
        .route("/api/gallery/{id}", delete(delete_gallery_item))
        .route("/api/gallery/{id}/move", post(move_gallery_item))
        // Project-scoped & legacy default image/thumb routes
        .route("/api/images/{project}/{filename}", get(serve_project_image))
        .route("/api/images/{filename}", get(serve_default_image))
        .route("/api/thumbs/{project}/{filename}", get(serve_project_thumbnail))
        .route("/api/thumbs/{filename}", get(serve_default_thumbnail))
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

async fn serve_favicon() -> impl IntoResponse {
    (
        [
            (header::CONTENT_TYPE, "image/png"),
            (header::CACHE_CONTROL, "public, max-age=86400"),
        ],
        FAVICON_PNG,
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

async fn list_projects(State(manager): State<JobManager>) -> impl IntoResponse {
    Json(manager.gallery.list_projects().await)
}

async fn create_project(
    State(manager): State<JobManager>,
    Json(body): Json<ProjectNameBody>,
) -> Response {
    match manager.gallery.create_project(&body.name).await {
        Ok(project) => (StatusCode::CREATED, Json(project)).into_response(),
        Err(err) => api_error(StatusCode::BAD_REQUEST, err.to_string()),
    }
}

async fn rename_project(
    State(manager): State<JobManager>,
    Path(id): Path<String>,
    Json(body): Json<ProjectNameBody>,
) -> Response {
    match manager.gallery.rename_project(&id, &body.name).await {
        Ok(project) => Json(project).into_response(),
        Err(err) => api_error(StatusCode::BAD_REQUEST, err.to_string()),
    }
}

async fn clear_project(State(manager): State<JobManager>, Path(id): Path<String>) -> Response {
    match manager.gallery.clear_project(&id).await {
        Ok(cleared) => Json(json!({ "project_id": id, "cleared": cleared })).into_response(),
        Err(err) => api_error(StatusCode::BAD_REQUEST, err.to_string()),
    }
}

async fn delete_project(State(manager): State<JobManager>, Path(id): Path<String>) -> Response {
    match manager.gallery.delete_project(&id).await {
        Ok(true) => Json(json!({ "deleted": id })).into_response(),
        Ok(false) => api_error(StatusCode::NOT_FOUND, format!("project '{id}' not found")),
        Err(err) => api_error(StatusCode::BAD_REQUEST, err.to_string()),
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

async fn submit_batch_generation(
    State(manager): State<JobManager>,
    Json(body): Json<BatchGenerateBody>,
) -> Response {
    if body.requests.is_empty() {
        return api_error(
            StatusCode::BAD_REQUEST,
            "requests must contain at least one model target".to_string(),
        );
    }
    if body.requests.len() > 32 {
        return api_error(
            StatusCode::BAD_REQUEST,
            "batch size cannot exceed 32 models at once".to_string(),
        );
    }

    let mut queued_jobs = Vec::with_capacity(body.requests.len());
    let mut errors = Vec::new();
    for req in body.requests {
        let label = req
            .model
            .clone()
            .unwrap_or_else(|| req.command.clone());
        match manager.submit(req).await {
            Ok(job) => queued_jobs.push(job),
            Err(err) => errors.push(format!("{label}: {err}")),
        }
    }

    if queued_jobs.is_empty() {
        return api_error(
            StatusCode::BAD_REQUEST,
            format!("no jobs queued: {}", errors.join("; ")),
        );
    }

    (
        StatusCode::ACCEPTED,
        Json(json!({
            "count": queued_jobs.len(),
            "jobs": queued_jobs,
            "errors": errors,
        })),
    )
        .into_response()
}

async fn cancel_all_jobs(State(manager): State<JobManager>) -> Response {
    match manager.cancel_all().await {
        Ok(cancelled) => Json(json!({ "cancelled": cancelled })).into_response(),
        Err(err) => api_error(StatusCode::INTERNAL_SERVER_ERROR, err.to_string()),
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
) -> Response {
    match manager
        .gallery
        .list(q.project.as_deref(), q.offset, q.limit)
        .await
    {
        Ok(items) => Json(items).into_response(),
        Err(err) => api_error(StatusCode::NOT_FOUND, err.to_string()),
    }
}

async fn delete_gallery_item(
    State(manager): State<JobManager>,
    Path(id): Path<String>,
    Query(q): Query<ProjectParam>,
) -> Response {
    match manager
        .gallery
        .delete_item(q.project.as_deref(), &id)
        .await
    {
        Ok(Some(project_id)) => {
            Json(json!({ "deleted": id, "project_id": project_id })).into_response()
        }
        Ok(None) => api_error(StatusCode::NOT_FOUND, format!("gallery item {id} not found")),
        Err(err) => api_error(StatusCode::BAD_REQUEST, err.to_string()),
    }
}

async fn move_gallery_item(
    State(manager): State<JobManager>,
    Path(id): Path<String>,
    Json(body): Json<MoveItemBody>,
) -> Response {
    match manager
        .gallery
        .move_item(&id, body.from_project.as_deref(), &body.target_project)
        .await
    {
        Ok(item) => Json(item).into_response(),
        Err(err) => api_error(StatusCode::BAD_REQUEST, err.to_string()),
    }
}

async fn serve_default_image(
    State(manager): State<JobManager>,
    Path(filename): Path<String>,
) -> Response {
    serve_image_inner(&manager, DEFAULT_PROJECT_ID, &filename).await
}

async fn serve_project_image(
    State(manager): State<JobManager>,
    Path((project, filename)): Path<(String, String)>,
) -> Response {
    serve_image_inner(&manager, &project, &filename).await
}

async fn serve_image_inner(manager: &JobManager, project: &str, filename: &str) -> Response {
    let Ok((path, bytes)) = manager.gallery.read_image(project, filename).await else {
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

async fn serve_default_thumbnail(
    State(manager): State<JobManager>,
    Path(filename): Path<String>,
) -> Response {
    serve_thumbnail_inner(&manager, DEFAULT_PROJECT_ID, &filename).await
}

async fn serve_project_thumbnail(
    State(manager): State<JobManager>,
    Path((project, filename)): Path<(String, String)>,
) -> Response {
    serve_thumbnail_inner(&manager, &project, &filename).await
}

async fn serve_thumbnail_inner(manager: &JobManager, project: &str, filename: &str) -> Response {
    match manager
        .gallery
        .get_or_create_thumbnail(project, filename)
        .await
    {
        Ok(bytes) => (
            [
                (header::CONTENT_TYPE, "image/jpeg"),
                (header::CACHE_CONTROL, "public, max-age=31536000, immutable"),
            ],
            bytes,
        )
            .into_response(),
        Err(_) => serve_image_inner(manager, project, filename).await,
    }
}

fn api_error(status: StatusCode, message: String) -> Response {
    (status, Json(json!({ "error": message }))).into_response()
}
