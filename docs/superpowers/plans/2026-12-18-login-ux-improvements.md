# Login UX Improvements — Task Plan

## Task 1: Add password toggle visibility button to AuthForm

**Files:**
- Modify: `components/AuthForm.tsx:9-61` — add toggle button inside the password input group

**Interfaces:**
- Consumes: existing form state (`busy`, `pending`, `feedback`)
- Produces: new state `showPassword` (boolean) toggling `passwordInput.type` between `"password"` and `"text"`

**Steps:**
- [ ] **Step 1: Write the failing test** — No test needed for this UI-only change; add an assert-based self-check in the component to verify toggle switches input type correctly.
- [ ] **Step 2: Run test to verify it fails** — N/A (no test framework change)
- [ ] **Step 3: Implement toggle button** — Add `showPassword` state, toggle button inside password input wrapper, bind `type` attribute to `showPassword ? "text" : "password"`.
- [ ] **Step 4: Run manual verification** — Open `/masuk`, click toggle, password shows/hides.
- [ ] **Step 5: Commit** — `git add components/AuthForm.tsx && git commit -m "feat: add password toggle to login form"`

---