// Catches render errors so the site never ends up as a blank page.
//
// Code-split chunks can fail to load (most often right after a new
// deployment, when the old chunk files are gone): then the page reloads once
// to fetch the new version. Other errors show a small message with a reload
// button instead of an empty screen.
import { Component } from "react";

const RELOAD_FLAG = "chunk-reload-attempted";

const isChunkLoadError = (error) =>
  /dynamically imported module|Importing a module script failed|error loading dynamically imported module|Failed to fetch|ChunkLoadError/i.test(
    String(error?.message || error)
  );

export default class AppErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error("App error:", error, info?.componentStack);

    if (isChunkLoadError(error)) {
      let alreadyTried = false;
      try {
        alreadyTried = sessionStorage.getItem(RELOAD_FLAG) === "1";
        sessionStorage.setItem(RELOAD_FLAG, "1");
      } catch {
        // Storage unavailable: still try one reload.
      }
      if (!alreadyTried) window.location.reload();
    }
  }

  componentDidMount() {
    // Loaded fine: allow a future reload attempt again.
    try {
      sessionStorage.removeItem(RELOAD_FLAG);
    } catch {
      // ignore
    }
  }

  render() {
    if (!this.state.error) return this.props.children;

    return (
      <div className="app-error" role="alert">
        <h1>Something went wrong</h1>
        <p>The page could not be loaded. Please reload to try again.</p>
        <button type="button" onClick={() => window.location.reload()}>
          Reload
        </button>
      </div>
    );
  }
}
