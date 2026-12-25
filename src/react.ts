"use client";

import { createElement, useEffect, useRef, type ReactElement } from "react";
import { button, type ButtonHandle, type ButtonOptions } from "./button";

export { configure } from "./config";

export type KeewayButtonProps = ButtonOptions & { className?: string };

/**
 * The Pay with Keeway button for React, also on server-rendered pages. React
 * skips functions and events on a custom element it hydrates, so this draws
 * <keeway-button> from an effect instead.
 */
export function KeewayButton(props: KeewayButtonProps): ReactElement {
  const { className, clientSecret, prefix, theme, shape, height, tagline, mode, testResult, disabled } = props;
  const host = useRef<HTMLDivElement>(null);
  const handle = useRef<ButtonHandle | null>(null);
  const latest = useRef(props);
  const canFetch = Boolean(props.fetchClientSecret);
  const look: ButtonOptions = {
    clientSecret,
    prefix,
    theme,
    shape,
    height,
    tagline,
    mode,
    testResult,
    disabled,
    fetchClientSecret: canFetch ? () => latest.current.fetchClientSecret!() : undefined,
  };

  useEffect(() => {
    latest.current = props;
  });

  useEffect(() => {
    const drawn = button(host.current!, {
      ...look,
      onSent: (info) => latest.current.onSent?.(info),
      onFailed: (info) => latest.current.onFailed?.(info),
      onClose: () => latest.current.onClose?.(),
      onError: (error) => latest.current.onError?.(error),
    });
    handle.current = drawn;
    return () => {
      handle.current = null;
      drawn.destroy();
    };
  }, []);

  // Only when the look or the checkout changes: each update draws the button again.
  useEffect(() => {
    handle.current?.update(look);
  }, [clientSecret, prefix, theme, shape, height, tagline, mode, testResult, disabled, canFetch]);

  return createElement("div", { ref: host, className });
}
