import { Component, type ErrorInfo, type ReactNode } from "react";

export type RouteRecoveryErrorPayload = {
  message: string;
};

type RouteRecoveryBoundaryProps = {
  children: ReactNode;
  resetKey: string | number;
  onError?: (payload: RouteRecoveryErrorPayload) => void;
};

type RouteRecoveryBoundaryState = {
  hasError: boolean;
};

export class RouteRecoveryBoundary extends Component<
  RouteRecoveryBoundaryProps,
  RouteRecoveryBoundaryState
> {
  constructor(props: RouteRecoveryBoundaryProps) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): RouteRecoveryBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    const message = error instanceof Error ? error.message : "Lỗi route không xác định.";
    console.error("[route-recovery-boundary]", error, info);
    this.props.onError?.({ message });
  }

  componentDidUpdate(prevProps: RouteRecoveryBoundaryProps) {
    if (prevProps.resetKey !== this.props.resetKey && this.state.hasError) {
      this.setState({ hasError: false });
    }
  }

  render() {
    if (this.state.hasError) {
      return null;
    }

    return this.props.children;
  }
}
