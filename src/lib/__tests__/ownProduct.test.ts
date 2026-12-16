import { describe, expect, it } from "vitest";
import { buildOwnProduct, describeOwnProduct } from "../ownProduct";

describe("ownProduct", () => {
  it("mahsulot bo'lmasa null", () => {
    expect(buildOwnProduct(undefined)).toBeNull();
    expect(buildOwnProduct({ usp: "arzon" })).toBeNull();
    expect(buildOwnProduct(["x"])).toBeNull();
    expect(buildOwnProduct({ product: " " })).toBeNull();
  });

  it("teglar, qavslar va boshqaruv belgilarini tozalaydi, uzunlikni cheklaydi", () => {
    const own = buildOwnProduct({
      product: "CRM <script>{{level}}</script>\n tizim",
      usp: "x".repeat(500),
    });
    expect(own?.product).toBe("CRM scriptlevel/script tizim");
    expect(own?.usp.length).toBe(300);
    expect(own?.audience).toBe("—");
  });

  it("baholovchi uchun tavsif", () => {
    const own = buildOwnProduct({ product: "Yuk tashish", audience: "do'konlar" });
    expect(own && describeOwnProduct(own)).toBe("Yuk tashish (mijoz: do'konlar)");
  });
});
