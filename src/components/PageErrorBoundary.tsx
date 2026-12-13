import { Component, type ErrorInfo, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { t } from "../i18n/i18n";

type Props = {
  /** Changing the key (the route path) clears a caught error, so navigating away recovers the page area. */
  resetKey: string;
  children: ReactNode;
};
type State = { failed: boolean; resetKey: string };

/**
 * Contains a render error of one routed page: the shell, navigation, toast and dialogs stay usable and
 * the page area shows a short, localized notice instead of a blank app.
 *
 * Privacy: neither the error message nor the stack is shown or logged, because page data can contain
 * personal training or account details. Only a fixed, generic console line is written.
 */
export class PageErrorBoundary extends Component<Props, State> {
  state: State = { failed: false, resetKey: this.props.resetKey };

  static getDerivedStateFromError(): Partial<State> {
    return { failed: true };
  }

  static getDerivedStateFromProps(props: Props, state: State): Partial<State> | null {
    return props.resetKey === state.resetKey ? null : { failed: false, resetKey: props.resetKey };
  }

  componentDidCatch(_error: unknown, _info: ErrorInfo) {
    console.error("MYLVL: a page could not be displayed.");
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <section className="panel page-error" role="alert">
        <h2>{t("This page could not be displayed.")}</h2>
        <p>{t("The rest of MYLVL keeps working. Try again or open another page.")}</p>
        <div className="page-error-actions">
          <button type="button" className="primary-button" onClick={() => this.setState({ failed: false })}>{t("Try again")}</button>
          <Link to="/" className="secondary-button">{t("Back to overview")}</Link>
        </div>
      </section>
    );
  }
}
