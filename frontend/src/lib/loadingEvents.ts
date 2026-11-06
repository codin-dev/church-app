// Simple event system for loading state
type LoadingCallback = () => void;

class LoadingEventEmitter {
  private startCallbacks: LoadingCallback[] = [];
  private stopCallbacks: LoadingCallback[] = [];

  onLoadingStart(callback: LoadingCallback) {
    this.startCallbacks.push(callback);
    return () => {
      this.startCallbacks = this.startCallbacks.filter(cb => cb !== callback);
    };
  }

  onLoadingStop(callback: LoadingCallback) {
    this.stopCallbacks.push(callback);
    return () => {
      this.stopCallbacks = this.stopCallbacks.filter(cb => cb !== callback);
    };
  }

  emitStart() {
    this.startCallbacks.forEach(cb => cb());
  }

  emitStop() {
    this.stopCallbacks.forEach(cb => cb());
  }
}

export const loadingEvents = new LoadingEventEmitter();
