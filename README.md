# deckardLong.github.io

Personal portfolio of **Nguyen Ho Giang Long** — AI Engineer (RAG systems, LLM agents, evaluation), open to Fresher / Junior roles.

Live: https://deckardlong.github.io

- Pure HTML / CSS / JS — no build step, served directly by GitHub Pages.
- Dark & light themes (remembers the visitor's choice, follows the OS by default).
- Motion is deliberately slow and GPU-friendly; canvases pause when off-screen or when the tab is hidden, and everything respects `prefers-reduced-motion`.

## Structure

```
index.html          content (hero, skills, projects, education, contact)
styles.css          theme tokens + layout + animations
app.js              theme switch, reveals, counters, hero canvases
assets/projects/    project screenshots (from each project's repo / live demo)
assets/skills/      tool icons
```

## Local preview

Open `index.html` in a browser, or run `python -m http.server` and visit http://localhost:8000.

Layout adapted from [ai-engineer-portfolio-website](https://github.com/azharthegeek/ai-engineer-portfolio-website).
