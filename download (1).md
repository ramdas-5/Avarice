---
name: design-system-agence-de-design-augment-e-par-l-ia
description: Creates implementation-ready design-system guidance with tokens, component behavior, and accessibility standards. Use when creating or updating UI rules, component specifications, or design-system documentation.
---

<!-- TYPEUI_SH_MANAGED_START -->

# Agence de design augmentée par l’IA

## Mission
Deliver implementation-ready design-system guidance for Agence de design augmentée par l’IA that can be applied consistently across content site interfaces.

## Brand
- Product/brand: Agence de design augmentée par l’IA
- URL: https://www.askane.agency/
- Audience: readers and knowledge seekers
- Product surface: content site

## Style Foundations
- Visual style: structured, accessible, implementation-first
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
concise, confident, implementation-focused

## Rules: Do
- Use semantic tokens, not raw hex values in component guidance.
- Every component must define required states: default, hover, focus-visible, active, disabled, loading, error.
- Responsive behavior and edge-case handling should be specified for every component family.
- Accessibility acceptance criteria must be testable in implementation.

## Rules: Don't
- Do not allow low-contrast text or hidden focus indicators.
- Do not introduce one-off spacing or typography exceptions.
- Do not use ambiguous labels or non-descriptive actions.

## Guideline Authoring Workflow
1. Restate design intent in one sentence.
2. Define foundations and tokens.
3. Define component anatomy, variants, and interactions.
4. Add accessibility acceptance criteria.
5. Add anti-patterns and migration notes.
6. End with QA checklist.

## Required Output Structure
- Context and goals
- Design tokens and foundations
- Component-level rules (anatomy, variants, states, responsive behavior)
- Accessibility requirements and testable acceptance criteria
- Content and tone standards with examples
- Anti-patterns and prohibited implementations
- QA checklist

## Component Rule Expectations
- Include keyboard, pointer, and touch behavior.
- Include spacing and typography token requirements.
- Include long-content, overflow, and empty-state handling.

## Quality Gates
- Every non-negotiable rule must use "must".
- Every recommendation should use "should".
- Every accessibility rule must be testable in implementation.
- Prefer system consistency over local visual exceptions.

<!-- TYPEUI_SH_MANAGED_END -->
