export class Logger {
  private context: string;

  constructor(context: string) {
    this.context = context;
  }

  info(message: string, meta?: Record<string, unknown>): void {
    const timestamp = new Date().toISOString();
    console.log(
      JSON.stringify({
        level: 'info',
        timestamp,
        context: this.context,
        message,
        ...meta,
      })
    );
  }

  error(message: string, error?: Error, meta?: Record<string, unknown>): void {
    const timestamp = new Date().toISOString();
    console.error(
      JSON.stringify({
        level: 'error',
        timestamp,
        context: this.context,
        message,
        error: error?.message,
        stack: error?.stack,
        ...meta,
      })
    );
  }

  warn(message: string, meta?: Record<string, unknown>): void {
    const timestamp = new Date().toISOString();
    console.warn(
      JSON.stringify({
        level: 'warn',
        timestamp,
        context: this.context,
        message,
        ...meta,
      })
    );
  }

  debug(message: string, meta?: Record<string, unknown>): void {
    if (process.env.NODE_ENV === 'development') {
      const timestamp = new Date().toISOString();
      console.debug(
        JSON.stringify({
          level: 'debug',
          timestamp,
          context: this.context,
          message,
          ...meta,
        })
      );
    }
  }
}
