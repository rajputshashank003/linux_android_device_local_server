import { Component, type ErrorInfo, type ReactNode } from 'react';

import './PageErrorBoundary.css';

type PageErrorBoundaryProps = {
	children: ReactNode;

	/** Change it (for example the path) to clear the error and try the page again. */
	resetKey?: string;
};

type PageErrorBoundaryState = {
	failed: boolean;
};

/**
 * Catches a page that fails to render, most often because its code could not be downloaded (the app was updated
 * while this tab was open, or the connection dropped). The rest of the app keeps working; the page offers Reload.
 * React only supports error boundaries as class components.
 */
export default class PageErrorBoundary extends Component<PageErrorBoundaryProps, PageErrorBoundaryState> {
	state: PageErrorBoundaryState = { failed: false };

	static getDerivedStateFromError(): PageErrorBoundaryState {
		return { failed: true };
	}

	componentDidCatch(error: Error, info: ErrorInfo): void {
		console.error('Page failed to load', error, info.componentStack);
	}

	componentDidUpdate(previous: PageErrorBoundaryProps): void {
		if (this.state.failed && previous.resetKey !== this.props.resetKey) this.setState({ failed: false });
	}

	reload = (): void => {
		window.location.reload();
	};

	render(): ReactNode {
		if (!this.state.failed) return this.props.children;
		return (
			<div className='page-error' role='alert'>
				<h2>This page could not load</h2>
				<p>The app may have been updated, or the connection dropped. Reloading fetches the latest version.</p>
				<button type='button' className='button primary' onClick={this.reload}>
					Reload
				</button>
			</div>
		);
	}
}
