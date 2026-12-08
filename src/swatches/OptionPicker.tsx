// The options of a variable product, drawn as staff set them up in wp-admin
// (CartFlows' Variation Swatches: type, colours, images, shape, size, tooltips,
// label position, out-of-stock style). Native radio buttons underneath, so
// keyboard and screen-reader use come from the browser.

import type { CSSProperties } from "react";
import type { Product, ProductOption } from "../api/store";
import { valueState } from "../api/variants";
import type { Choices } from "../api/variants";
import { navigateTo } from "../navigation";
import type { SwatchContext, SwatchSettings } from "./settings";
import "./swatches.css";

type Props = {
  product: Product;
  /** The options to draw (all of them, or the catalog option on a card). */
  options: ProductOption[];
  choices: Choices;
  onChange: (choices: Choices) => void;
  /** Stock of a variation, when known. */
  inStock: (variationId: string) => boolean | undefined;
  context: SwatchContext;
  style: SwatchSettings["style"];
  /** Where the option name goes; cards: "stacked" or "none". */
  labelPosition: "none" | "stacked" | "inline";
  disableOutOfStock: boolean;
  /** "Select"-type options become buttons instead of a drop-down. */
  autoConvert: boolean;
  /** Unique per picker on the page (radio groups need distinct names). */
  idPrefix: string;
  /** Cards: values shown before "+N more", which links to the product. */
  limit?: number;
  moreHref?: string;
  compact?: boolean;
  alignment?: "left" | "center" | "right";
};

/** Box size and corners, as the plugin computes them (Swatches.php). */
export function swatchBox(
  option: ProductOption,
  context: SwatchContext,
): { width: number; height: number; radius: string } {
  const size = option.size || 24;
  switch (option.shape) {
    case "circle":
      return { width: size, height: size, radius: "50%" };
    case "square":
      return { width: size, height: size, radius: "0px" };
    case "rounded":
      return { width: size, height: size, radius: "3px" };
    case "custom":
      return {
        width: option.width || 24,
        height: option.height || 24,
        radius: "0px",
      };
    default:
      return {
        width: context.minWidth || 24,
        height: context.minHeight || 24,
        radius: `${context.radius}px`,
      };
  }
}

export default function OptionPicker({
  product,
  options,
  choices,
  onChange,
  inStock,
  context,
  style,
  labelPosition,
  disableOutOfStock,
  autoConvert,
  idPrefix,
  limit = 0,
  moreHref,
  compact = false,
  alignment = "left",
}: Props) {
  const themeVars = {
    "--swatch-border-color": style.borderColor,
    "--swatch-border-width": `${context.borderWidth}px`,
    "--swatch-font-size": `${context.fontSize}px`,
    "--swatch-tooltip-bg": style.tooltipBackground,
    "--swatch-tooltip-color": style.tooltipColor,
    "--swatch-tooltip-size": `${style.tooltipFontSize}px`,
    ...(style.labelFontSize
      ? { "--swatch-label-size": `${style.labelFontSize}px` }
      : {}),
  } as CSSProperties;

  function choose(key: string, value: string | null) {
    const next = { ...choices };
    if (value) next[key] = value;
    else delete next[key];
    onChange(next);
  }

  return (
    <div
      className={`option-picker ${compact ? "compact" : ""} align-${alignment}`}
      style={themeVars}
    >
      {options.map((option) => {
        const selected = option.values.find(
          (item) => item.value === choices[option.key],
        );
        const dropdown =
          !context.enabled || (option.type === "select" && !autoConvert);
        const states = new Map(
          option.values.map((item) => [
            item.value,
            valueState(product, option, item.value, choices, inStock),
          ]),
        );
        const blocked = (value: string) => {
          const state = states.get(value);
          return (
            state === "unavailable" ||
            (state === "out-of-stock" && disableOutOfStock)
          );
        };
        const visible = option.values.filter(
          (item) =>
            !(
              context.disabledStyle === "hide" &&
              blocked(item.value) &&
              item.value !== choices[option.key]
            ),
        );
        const shown = limit > 0 ? visible.slice(0, limit) : visible;
        const hidden = visible.length - shown.length;
        const box = swatchBox(option, context);
        const name = `${idPrefix}-${option.key}`;
        return (
          <fieldset
            key={option.key}
            className={`swatch-option label-${labelPosition}`}
          >
            <legend
              className={
                labelPosition === "none" ? "visually-hidden" : "swatch-legend"
              }
            >
              {option.name}
              {labelPosition === "stacked" && selected && (
                <span className="swatch-selected">: {selected.label}</span>
              )}
            </legend>
            {dropdown ? (
              <select
                className="swatch-select"
                aria-label={option.name}
                value={choices[option.key] ?? ""}
                onChange={(event) =>
                  choose(option.key, event.target.value || null)
                }
              >
                <option value="">Choose {option.name.toLowerCase()}</option>
                {option.values.map((item) => (
                  <option
                    key={item.value}
                    value={item.value}
                    disabled={blocked(item.value)}
                  >
                    {item.label}
                    {states.get(item.value) === "out-of-stock"
                      ? " (out of stock)"
                      : ""}
                  </option>
                ))}
              </select>
            ) : (
              <div className="swatch-values">
                {shown.map((item) => {
                  const state = states.get(item.value)!;
                  const disabled = blocked(item.value);
                  const checked = choices[option.key] === item.value;
                  const kind =
                    option.type === "color" && item.color
                      ? "color"
                      : option.type === "image" && item.image
                        ? "image"
                        : "label";
                  const swatchStyle: CSSProperties = {
                    minWidth: box.width,
                    minHeight: box.height,
                    borderRadius: box.radius,
                    ...(kind !== "label"
                      ? { width: box.width, height: box.height }
                      : {}),
                  };
                  const fill: CSSProperties =
                    kind === "color"
                      ? { background: item.color!, borderRadius: box.radius }
                      : kind === "image"
                        ? {
                            backgroundImage: `url(${JSON.stringify(item.image)})`,
                            borderRadius: box.radius,
                          }
                        : {};
                  const tooltip = context.tooltip && kind !== "label";
                  return (
                    <label
                      key={item.value}
                      className={[
                        "swatch",
                        `swatch-${kind}`,
                        checked ? "is-selected" : "",
                        disabled ? `is-disabled ${context.disabledStyle}` : "",
                        state === "out-of-stock" ? "is-sold-out" : "",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                      style={swatchStyle}
                    >
                      <input
                        type="radio"
                        className="visually-hidden"
                        name={name}
                        value={item.value}
                        checked={checked}
                        disabled={disabled}
                        aria-label={
                          state === "out-of-stock"
                            ? `${item.label} (out of stock)`
                            : item.label
                        }
                        onChange={() => choose(option.key, item.value)}
                        // A second click on the chosen value clears it, as the
                        // plugin's swatches do.
                        onClick={() => {
                          if (checked) choose(option.key, null);
                        }}
                      />
                      {kind === "label" ? (
                        <span className="swatch-text" aria-hidden="true">
                          {item.label}
                        </span>
                      ) : (
                        <span className="swatch-fill" style={fill} />
                      )}
                      {tooltip && (
                        <span className="swatch-tooltip" aria-hidden="true">
                          {kind === "image" && style.tooltipImage && (
                            <span
                              className="swatch-tooltip-image"
                              style={{
                                backgroundImage: `url(${JSON.stringify(item.image)})`,
                              }}
                            />
                          )}
                          {item.name}
                        </span>
                      )}
                    </label>
                  );
                })}
                {hidden > 0 && moreHref && (
                  <a
                    className="swatch-more"
                    href={moreHref}
                    onClick={(event) => navigateTo(event, moreHref)}
                  >
                    +{hidden} more
                  </a>
                )}
              </div>
            )}
          </fieldset>
        );
      })}
    </div>
  );
}
