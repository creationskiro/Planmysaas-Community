// Community Edition: no analytics. These keep the hosted app's call sites
// compiling and send nothing anywhere.

export function track(_name: string, _props?: Record<string, string | number | boolean>): void {}

export function trackConversion(_name: string, _props?: Record<string, string | number | boolean>): void {}
