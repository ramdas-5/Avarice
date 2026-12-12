---
name: design-system-fabric-vc
description: Creates implementation-ready design-system guidance with tokens, component behavior, and accessibility standards. Use when creating or updating UI rules, component specifications, or design-system documentation.
---

<!-- TYPEUI_SH_MANAGED_START -->

# Fabric.vc

## Mission
Deliver implementation-ready design-system guidance for Fabric.vc that can be applied consistently across content site interfaces.

## Brand
- Product/brand: Fabric.vc
- URL: https://www.fabric.vc/
- Audience: readers and knowledge seekers
- Product surface: content site

## Style Foundations
- Visual style: structured, accessible, implementation-first
- Main font style: `font.family.primary=Ralegrotesk Regular`, `font.family.stack=Ralegrotesk Regular, Arial, sans-serif`, `font.size.base=16px`, `font.weight.base=400`, `font.lineHeight.base=22px`
- Typography scale: `font.size.xs=11.01px`, `font.size.sm=11.62px`, `font.size.md=12px`, `font.size.lg=14px`, `font.size.xl=16px`, `font.size.2xl=17.42px`, `font.size.3xl=17.73px`, `font.size.4xl=18px`
- Color palette: `color.text.primary=#333333`, `color.surface.base=#000000`, `color.text.tertiary=#222222`, `color.text.inverse=#313131`, `color.surface.muted=#ffffff`, `color.surface.raised=#f5f7fa`, `color.surface.strong=#f37021`
- Spacing scale: `space.1=5px`, `space.2=8px`, `space.3=9px`, `space.4=10px`, `space.5=12px`, `space.6=14px`, `space.7=15px`, `space.8=16px`
- Radius/shadow/motion tokens: `radius.xs=6px`, `radius.sm=50px` | `motion.duration.instant=200ms`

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
