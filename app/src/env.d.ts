import 'react';

declare module 'react' {
    /** Lets components pass CSS custom properties through the style prop. */
    interface CSSProperties {
        [property: `--${string}`]: string | number | undefined;
    }
}
