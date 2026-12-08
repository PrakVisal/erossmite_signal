/** Decorative animated background (pure CSS, see `.bg-fx` in globals.css). Stops with "reduce motion". */
export default function Background() {
  return (
    <div className="bg-fx" aria-hidden="true">
      <div className="bg-grid" />
      <div className="bg-glow a" />
      <div className="bg-glow b" />
    </div>
  );
}
