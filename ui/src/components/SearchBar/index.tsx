import { useEffect } from "react";
import "./index.css";

interface SearchBarProps {
  setSearchText: (t: string) => void;
  searchString: string;
  disabled?: boolean;
}

const SearchBar = (props: SearchBarProps) => {
  const { setSearchText, searchString, disabled } = props;

  useEffect(() => {
    if (disabled) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
      const target = ev.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (ev.key === "Enter" || (ev.key.length === 1 && /[a-zA-Z0-9\u4e00-\u9fa5]/.test(ev.key))) {
        const el = document.getElementById("search-bar");
        if (el && document.activeElement !== el) {
          el.focus();
        }
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [disabled]);

  return (
    <div className="search span-3">
      <div className="search-wraper">
        <input
          id="search-bar"
          type="search"
          placeholder="按任意键直接开始搜索"
          value={searchString}
          onChange={(ev) => {
            setSearchText(ev.target.value);
          }}
        />
      </div>
    </div>
  );
};

export default SearchBar;
