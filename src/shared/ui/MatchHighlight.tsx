import { memo } from "react";
import { cx } from "../lib/cx";
import { splitByMatches } from "../lib/searchMatch";

/**
 * Qidiruvga mos qismni belgilab ko'rsatadi (`<mark>`): ism qismi, telefonning mos raqamlari (formatdan qat'i nazar),
 * «EL-100653» dagi raqam. Ega 2026-12-19: «topgan narsasini belgilab tursin — foydalanuvchi nega shu natija
 * chiqqanini bilsin». Mos kelmasa — matn o'zgarishsiz.
 */
export const MATCH_MARK_CLASS =
  "rounded-[3px] bg-warning-soft px-px font-semibold text-text [box-decoration-break:clone] [-webkit-box-decoration-break:clone]";

type MatchHighlightProps = {
  text: string;
  query: string;
  /** `<mark>` uchun qo'shimcha klass. */
  markClassName?: string;
};

const MatchHighlight = ({ text, query, markClassName }: MatchHighlightProps) => {
  const parts = splitByMatches(text, query);
  if (parts.length <= 1 && !parts[0]?.match) return <>{text}</>;
  return (
    <>
      {parts.map((part, index) =>
        part.match ? (
          <mark key={index} data-testid="search-match" className={cx(MATCH_MARK_CLASS, markClassName)}>
            {part.text}
          </mark>
        ) : (
          <span key={index}>{part.text}</span>
        ),
      )}
    </>
  );
};

export default memo(MatchHighlight);
