import { Component, type ErrorInfo, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { ChunkLoadError } from "../app/lazyRoute";
import { t } from "../i18n/i18n";

type Props = {
  /** Changing the key (the route path) clears a caught error, so navigating away recovers the page area. */
  resetKey: string;
  children: ReactNode;
  /** Optional frame around the notice (e.g. the dialog frame of the camera counters). */
  wrap?: (notice: ReactNode) => ReactNode;
};
type State = { failed: boolean; chunk: ChunkLoadError | null; resetKey: string };

/**
 * Contains a render error of one routed page: the shell, navigation, toast and dialogs stay usable and
 * the page area shows a short, localized notice instead of a blank app.
 *
 * Privacy: neither the error message nor the stack is shown or logged, because page data can contain
 * personal training or account details. Only a fixed, generic console line is written.
 *
 * A page whose code could not be downloaded (ChunkLoadError, Phase 7.2c) gets its own notice: "Try again"
 * starts a new download, "Reload MYLVL" fetches the current version after a deploy.
 */
export class PageErrorBoundary extends Component<Props, State> {
  state: State = { failed: false, chunk: null, resetKey: this.props.resetKey };

  static getDerivedStateFromError(error: unknown): Partial<State> {
    return { failed: true, chunk: error instanceof ChunkLoadError ? error : null };
  }

  static getDerivedStateFromProps(props: Props, state: State): Partial<State> | null {
    if (props.resetKey === state.resetKey) return null;
    state.chunk?.retry(); // navigating away and back tries the download again (idempotent)
    return { failed: false, chunk: null, resetKey: props.resetKey };
  }

  retry = () => {
    this.state.chunk?.retry();
    this.setState({ failed: false, chunk: null });
  };

  componentDidCatch(_error: unknown, _info: ErrorInfo) {
    console.error("MYLVL: a page could not be displayed.");
  }

  render() {
    if (!this.state.failed) return this.props.children;
    const wrap = this.props.wrap ?? ((notice: ReactNode) => notice);
    if (this.state.chunk) return wrap(
      <section className="panel page-error" role="alert" data-testid="chunk-load-error">
        <h2>{t("This part of MYLVL could not be loaded.")}</h2>
        <p>{t("Check your connection and try again. If MYLVL was just updated, reload to get the new version.")}</p>
        <div className="page-error-actions">
          <button type="button" className="primary-button" onClick={this.retry}>{t("Try again")}</button>
          <button type="button" className="secondary-button" onClick={() => window.location.reload()}>{t("Reload MYLVL")}</button>
        </div>
      </section>
    );
    return wrap(
      <section className="panel page-error" role="alert">
        <h2>{t("This page could not be displayed.")}</h2>
        <p>{t("The rest of MYLVL keeps working. Try again or open another page.")}</p>
        <div className="page-error-actions">
          <button type="button" className="primary-button" onClick={this.retry}>{t("Try again")}</button>
          <Link to="/" className="secondary-button">{t("Back to overview")}</Link>
        </div>
      </section>
    );
  }
}
