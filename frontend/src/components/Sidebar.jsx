const categories = ["All cuts", "Goat", "Sheep", "Mutton"];

export default function Sidebar({ selected = "All cuts", onSelect = () => {} }) {
  return (
    <aside className="sidebar">
      <h2>Shop by category</h2>
      {categories.map((category) => (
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
