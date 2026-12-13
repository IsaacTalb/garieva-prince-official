# Garieva Prince Design System

A unified design system combining Apple's Liquid Glass philosophy with GP brand identity.

## Tokens

### Colors

**Brand / Neutral**
| Token | Value | Usage |
|-------|-------|-------|
| `--background` | #f7f6f3 | App background |
| `--foreground` | #191817 | Primary text |
| `--muted` | #706d69 | Secondary text |
| `--accent` | #171717 | Buttons, links, strong UI elements |
| `--line` | rgb(39 34 29 / 11%) | Subtle borders |

**Status**
| Token | Value | Usage |
|-------|-------|-------|
| `--status-success` | #195c32 | Success states, badges |
| `--status-warning` | #754600 | Warning states |
| `--status-danger` | #9b2424 | Error/danger states |

**Glass Materials**
| Token | Value | Usage |
|-------|-------|-------|
| `--glass-surface` | rgb(255 255 255 / 68%) | Standard glass surfaces |
| `--glass-surface-strong` | rgb(255 255 255 / 84%) | Stronger glass (more opaque) |
| `--glass-border` | rgb(255 255 255 / 78%) | Glass borders |
| `--glass-blur` | 22px | Backdrop blur amount |
| `--glass-shadow` | 0 18px 48px rgb(34 30 25 / 8%) \| inset 0 1px 0 rgb(255 255 255 / 85%) | Glass shadow/elevation |

### Typography

| Token | Value | Usage |
|-------|-------|-------|
| `--type-caption` | .8125rem (13px) | Small labels, hints |
| `--type-body` | 1rem (16px) | Body text |
| `--type-title` | 1.5rem (24px) | Section titles |

### Spacing

Predefined scale: `var(--space-1)` through `var(--space-12)` from 4px to 48px.

### Radii

| Token | Value |
|-------|-------|
| `--radius-xs` | calc(var(--radius-unit) * 1.5) = 6px |
| `--radius-sm` | calc(var(--radius-unit) * 2) = 8px |
| `--radius-md` | calc(var(--radius-unit) * 3) = 12px |
| `--radius-lg` | calc(var(--radius-unit) * 4) = 16px |
| `--radius-xl` | calc(var(--radius-unit) * 6) = 24px |
| `--radius-2xl` | calc(var(--radius-unit) * 8) = 32px |

### Motion

| Token | Value |
|-------|-------|
| `--motion-fast` | 120ms |
| `--motion-normal` | 200ms |
| `--ease-standard` | cubic-bezier(.2, .8, .2, 1) |

## Components

### Button

```css
.ds-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 44px;
  padding: 0.65rem 1rem;
  border: 1px solid var(--accent);
  border-radius: var(--radius-sm);
  background: var(--accent);
  color: white;
}

.ds-button--secondary { background: white; color: var(--foreground); border-color: var(--border-control); }
.ds-button--danger { background: var(--status-danger); border-color: var(--status-danger); }
```

**Usage:** Primary actions, confirmations. Use `.ds-button--secondary` for outline style.

### Glass Surface

```css
.ds-glass {
  background: white;
  border: 1px solid var(--border-control);
  border-radius: var(--radius-lg);
  padding: var(--space-4);
  box-shadow: var(--glass-shadow);
}

/* With backdrop filter (when supported) */
@supports (backdrop-filter: blur(1px)) {
  .ds-glass:not(.ds-glass--opaque) {
    background: var(--glass-regular);
    backdrop-filter: blur(var(--glass-blur));
  }
  .ds-glass--clear { background: var(--glass-clear); }
}
```

**Usage:** Floating panels, toolbars, overlays. Add `.ds-glass--opaque` to force solid white.

### Badge

```css
.ds-badge {
  display: inline-block;
  padding: 0.25rem 0.5rem;
  border: 1px solid currentColor;
  border-radius: var(--radius-xs);
  background: white;
  font-size: var(--type-caption);
}

.ds-badge--success { color: var(--status-success); }
.ds-badge--warning { color: var(--status-warning); }
.ds-badge--danger { color: var(--status-danger); }
```

### Skeleton

```css
.ds-skeleton {
  min-height: 1.5rem;
  background: #e6e2dc;
  border-radius: var(--radius-xs);
}
```

### Breadcrumb

```html
<ul class="ds-breadcrumb">
  <li><a href="/">Home</a></li>
  <li><a href="/admin">Admin</a></li>
  <li aria-current="page">Dashboard</li>
</ul>
```

### Toast

```css
.ds-toast {
  display: flex;
  align-items: center;
  gap: var(--space-4);
  padding: var(--space-4);
  background: white;
  border: 1px solid var(--border-control);
  border-radius: var(--radius-md);
}
```

## Accessibility

### Focus Management

All interactive elements have visible focus indicators using `--focus-ring` (#514536).

### Reduced Motion

```css
@media (prefers-reduced-motion: reduce) {
  .ds-button { transition: none; }
  .ds-button:active:not(:disabled) { transform: none; }
}
```

### Reduced Transparency & Contrast

```css
@media (prefers-reduced-transparency: reduce), (prefers-contrast: more) {
  .ds-glass { background: white !important; backdrop-filter: none !important; }
}
```

## Guidelines

1. **Content surfaces** (tables, forms, photos, long-form text) should use solid backgrounds, never glass.
2. **Navigation/toolbars/overlays** may use liquid glass for visual hierarchy.
3. Avoid excessive blur or decorative animations.
4. Use `.ds-glass--opaque` class when accessibility requires fallback to opaque white.
5. Always provide a non-glass alternative for users with reduced transparency preference.

## Migration Notes

- Existing `.liquid-glass` elements should be reviewed and replaced with `.ds-glass` where appropriate.
- The old glass styles are still available but deprecated; prefer the new tokens.