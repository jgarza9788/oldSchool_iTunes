import { Component, h, type ComponentChildren, type FunctionComponent } from 'preact';

/**
 * Re-render only when a prop changes. Written here rather than imported from `preact/compat`, which also changes
 * how every `onChange` in the app behaves (it fires on each keystroke and drag step, like `onInput`).
 */
export function memo<P extends object>(view: (props: P) => ComponentChildren): FunctionComponent<P> {
  class Memo extends Component<P> {
    shouldComponentUpdate(next: P): boolean {
      const prev = this.props as Record<string, unknown>;
      const keys = Object.keys(next);
      return keys.length !== Object.keys(prev).length || keys.some((k) => prev[k] !== (next as Record<string, unknown>)[k]);
    }
    render(): ComponentChildren {
      return h(view as FunctionComponent<P>, this.props as P);
    }
  }
  return Memo as unknown as FunctionComponent<P>;
}
