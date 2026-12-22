// The "*" after a required field's label: seen as a star, heard as
// "required" (a screen reader said "star"). A11Y 2026-12-22.
export function RequiredMark() {
  return (
    <>
      <span aria-hidden="true">*</span>
      <span className="sr-only">(required)</span>
    </>
  );
}
