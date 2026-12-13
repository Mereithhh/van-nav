import { useEffect, useMemo, useState } from "react";
import "./index.css";
import { copyToClipboard, getLogoUrl } from "../../utils/check";
import { getJumpTarget } from "../../utils/setting";

const AVATAR_COLORS = [
  "#3b82f6",
  "#10b981",
  "#8b5cf6",
  "#f59e0b",
  "#ef4444",
  "#06b6d4",
  "#ec4899",
  "#6366f1",
];

function pickColor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = seed.charCodeAt(i) + ((hash << 5) - hash);
  }
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
}

interface CardProps {
  title: string;
  url: string;
  des: string;
  logo?: string;
  catelog?: string;
  onClick: () => void;
  index: number;
  isSearching: boolean;
  isVirtual?: boolean;
  isInternalActive?: boolean;
  noImageMode?: boolean;
  compactMode?: boolean;
  canEdit?: boolean;
  onQuickEdit?: () => void;
}

const Card = ({
  title,
  url,
  des,
  logo,
  catelog,
  onClick,
  index,
  isSearching,
  isVirtual,
  isInternalActive,
  noImageMode,
  compactMode,
  canEdit,
  onQuickEdit,
}: CardProps) => {
  const [imgError, setImgError] = useState(false);
  const [copied, setCopied] = useState(false);

  const imgSrc = useMemo(() => {
    if (!logo) return "";
    if (url === "admin" || url === "toggleJumpTarget") return logo;
    return getLogoUrl(logo);
  }, [logo, url]);

  useEffect(() => {
    setImgError(false);
  }, [imgSrc]);

  const initialChar = (title || "?").trim().charAt(0).toUpperCase();
  const avatarBg = useMemo(() => pickColor(title || url || "nav"), [title, url]);

  const showNumIndex = index < 10 && isSearching;
  const isActionableLink = !isVirtual && url && url !== "toggleJumpTarget" && url !== "admin";

  const handleCopy = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const ok = await copyToClipboard(url);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1400);
    }
  };

  const handleEdit = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    onQuickEdit?.();
  };

  return (
    <a
      href={url === "toggleJumpTarget" ? undefined : url}
      onClick={(e) => {
        if (url === "toggleJumpTarget") {
          e.preventDefault();
        }
        onClick();
      }}
      target={url === "toggleJumpTarget" ? undefined : getJumpTarget() === "blank" ? "_blank" : "_self"}
      rel="noreferrer"
      className={`card-box${compactMode ? " card-compact" : ""}`}
    >
      {showNumIndex && <span className="card-index">{index + 1}</span>}
      {isActionableLink && (
        <div className="card-quick-actions">
          <button
            type="button"
            className="card-action-btn"
            title={copied ? "已复制" : "复制链接"}
            onClick={handleCopy}
          >
            {copied ? "✓" : "⧉"}
          </button>
          {canEdit && onQuickEdit && (
            <button
              type="button"
              className="card-action-btn"
              title="快捷编辑"
              onClick={handleEdit}
            >
              ✎
            </button>
          )}
        </div>
      )}
      <div className="card-content">
        {!noImageMode && (
          <div className="card-left">
            {imgSrc && !imgError ? (
              <img
                src={imgSrc}
                alt={title}
                loading="lazy"
                onError={() => setImgError(true)}
              />
            ) : (
              <div className="card-avatar-fallback" style={{ backgroundColor: avatarBg }}>
                {initialChar}
              </div>
            )}
          </div>
        )}
        <div className="card-right">
          <div className="card-right-top">
            <span className="card-right-title" title={title}>
              {title}
            </span>
            {isInternalActive && (
              <span className="card-lan-badge" title="当前使用内网地址">
                LAN
              </span>
            )}
            {catelog && (
              <span className="card-tag" title={catelog}>
                {catelog}
              </span>
            )}
          </div>
          <div className="card-right-bottom" title={des}>
            {des}
          </div>
        </div>
      </div>
    </a>
  );
};

export default Card;
