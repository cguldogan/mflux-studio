mod config;
mod gallery;
mod jobs;
mod mflux;
mod routes;

use std::net::SocketAddr;

use anyhow::{Context, Result};
use clap::Parser;
use tokio::net::TcpListener;
use tracing::info;
use tracing_subscriber::EnvFilter;

use crate::config::AppConfig;
use crate::gallery::GalleryStore;
use crate::jobs::JobManager;

#[tokio::main]
async fn main() -> Result<()> {
    tracing_subscriber::fmt()
        .with_env_filter(
            EnvFilter::try_from_default_env().unwrap_or_else(|_| EnvFilter::new("info")),
        )
        .init();

    let mut config = AppConfig::parse();
    let cwd = std::env::current_dir()?;
    if config.mflux_dir.is_relative() {
        let joined = cwd.join(&config.mflux_dir);
        config.mflux_dir = joined.canonicalize().unwrap_or(joined);
    }
    if config.output_dir.is_relative() {
        config.output_dir = cwd.join(&config.output_dir);
    }

    let gallery_store = GalleryStore::load(config.output_dir.clone())?;

    info!(
        mflux_dir = %config.mflux_dir.display(),
        output_dir = %config.output_dir.display(),
        "discovering mflux capabilities..."
    );

    let capabilities = mflux::discover_capabilities(&config).await?;
    let t2i_count = capabilities
        .commands
        .iter()
        .filter(|c| c.category == "text-to-image")
        .count();
    info!(
        mflux_version = %capabilities.mflux_version,
        total_commands = capabilities.commands.len(),
        text_to_image_commands = t2i_count,
        "mflux discovery complete"
    );

    let manager = JobManager::new(config.clone(), capabilities, gallery_store);
    let app = routes::create_router(manager);

    let addr: SocketAddr = format!("{}:{}", config.host, config.port)
        .parse()
        .with_context(|| format!("invalid bind address {}:{}", config.host, config.port))?;
    let listener = TcpListener::bind(addr)
        .await
        .with_context(|| format!("failed to bind {addr}"))?;

    info!("mflux-studio listening on http://{addr}");

    axum::serve(listener, app)
        .with_graceful_shutdown(shutdown_signal())
        .await?;

    Ok(())
}

async fn shutdown_signal() {
    let _ = tokio::signal::ctrl_c().await;
    info!("shutting down mflux-studio");
}
