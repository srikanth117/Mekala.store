export default function Sidebar({ categories = [], selected = "All cuts", onSelect = () => {} }) {
  const options = ["All cuts", ...categories];
  return (
    <aside className="sidebar">
      <h2>Shop by category</h2>
      {options.map((category) => (
        <button
          className={selected === category ? "sidebar-link is-active" : "sidebar-link"}
          key={category}
          onClick={() => onSelect(category)}
        >
          {category}
        </button>
      ))}
    </aside>
  );
}
