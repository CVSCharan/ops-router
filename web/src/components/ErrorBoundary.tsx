import { Component, type ErrorInfo, type ReactNode } from "react";
import { AlertTriangle, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

interface ErrorBoundaryProps {
  children: ReactNode;
  fallbackTitle?: string;
}

interface ErrorBoundaryState {
  error: Error | null;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("View render error:", error, info);
  }

  render() {
    if (this.state.error) {
      return (
        <Card className="mx-auto my-8 max-w-lg border-destructive/40">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-destructive">
              <AlertTriangle className="h-4 w-4" />
              {this.props.fallbackTitle || "Something went wrong in this view"}
            </CardTitle>
            <CardDescription>
              The rest of ORP Gateway is still running safely. You can recover this view below.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <pre className="overflow-x-auto rounded-md border border-border bg-muted/40 p-3 font-mono text-xs text-muted-foreground">
              {this.state.error.message}
            </pre>
            <div className="flex gap-2">
              <Button
                size="sm"
                onClick={() => this.setState({ error: null })}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Recover View
              </Button>
              <Button variant="outline" size="sm" onClick={() => window.location.reload()}>
                Reload App
              </Button>
            </div>
          </CardContent>
        </Card>
      );
    }
    return this.props.children;
  }
}
