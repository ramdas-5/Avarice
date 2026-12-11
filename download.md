# Agence de design augmentée par l’IA

## Mission
Create implementation-ready, token-driven UI guidance for Agence de design augmentée par l’IA that is optimized for consistency, accessibility, and fast delivery across content site.

## Brand
- Product/brand: Agence de design augmentée par l’IA
- URL: https://www.askane.agency/
- Audience: readers and knowledge seekers
- Product surface: content site

## Style Foundations
- Visual style: clean, functional, implementation-oriented
- Main font style: `font.family.primary=Figtree`, `font.family.stack=Figtree, Arial, sans-serif`, `font.size.base=16px`, `font.weight.base=400`, `font.lineHeight.base=24px`
- Typography scale: `font.size.xs=12.5px`, `font.size.sm=13px`, `font.size.md=13.5px`, `font.size.lg=14px`, `font.size.xl=14.5px`, `font.size.2xl=15px`, `font.size.3xl=15.5px`, `font.size.4xl=16px`
- Color palette: `color.text.primary=#161616`, `color.text.secondary=#f3f1ee`, `color.text.tertiary=#9a9896`, `color.surface.muted=#ffffff`, `color.surface.base=#000000`, `color.surface.raised=#0b0a0d`
- Spacing scale: `space.1=1px`, `space.2=3px`, `space.3=4px`, `space.4=4.4px`, `space.5=5.4px`, `space.6=8px`, `space.7=10px`, `space.8=11px`
- Radius/shadow/motion tokens: `radius.xs=8px`, `radius.sm=10px`, `radius.md=11px`, `radius.lg=17px`, `radius.xl=18px`, `radius.2xl=21px`, `radius.step7=22px`, `radius.step8=23px` | `shadow.1=rgba(255, 93, 34, 0.35) 0px 10px 30px 0px` | `motion.duration.instant=250ms`, `motion.duration.fast=300ms`, `motion.duration.normal=350ms`, `motion.duration.slow=400ms`, `motion.duration.slower=450ms`, `motion.duration.step6=500ms`, `motion.duration.step7=600ms`, `motion.duration.step8=900ms`

## Accessibility
- Target: WCAG 2.2 AA
- Keyboard-first interactions required.
- Focus-visible rules required.
- Contrast constraints required.

## Writing Tone
Concise, confident, implementation-focused.

## Rules: Do
- Use semantic tokens, not raw hex values, in component guidance.
- Every component must define states for default, hover, focus-visible, active, disabled, loading, and error.
- Component behavior should specify responsive and edge-case handling.
- Interactive components must document keyboard, pointer, and touch behavior.
- Accessibility acceptance criteria must be testable in implementation.

## Rules: Don't
- Do not allow low-contrast text or hidden focus indicators.
- Do not introduce one-off spacing or typography exceptions.
- Do not use ambiguous labels or non-descriptive actions.
- Do not ship component guidance without explicit state rules.

## Guideline Authoring Workflow
1. Restate design intent in one sentence.
2. Define foundations and semantic tokens.
3. Define component anatomy, variants, interactions, and state behavior.
4. Add accessibility acceptance criteria with pass/fail checks.
5. Add anti-patterns, migration notes, and edge-case handling.
6. End with a QA checklist.

## Required Output Structure
- Context and goals.
- Design tokens and foundations.
- Component-level rules (anatomy, variants, states, responsive behavior).
- Accessibility requirements and testable acceptance criteria.
- Content and tone standards with examples.
- Anti-patterns and prohibited implementations.
- QA checklist.

## Component Rule Expectations
- Include keyboard, pointer, and touch behavior.
- Include spacing and typography token requirements.
- Include long-content, overflow, and empty-state handling.
- Include known page component density: buttons (143), links (72), cards (32), inputs (8), navigation (1).


## Quality Gates
- Every non-negotiable rule must use "must".
- Every recommendation should use "should".
- Every accessibility rule must be testable in implementation.
- Teams should prefer system consistency over local visual exceptions.
