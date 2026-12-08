import { z } from "zod";

export const contactSchema = z.object({
  name: z.string().trim().min(2, "Enter your name (at least 2 characters)").max(100),
  email: z.string().trim().toLowerCase().email("Enter a valid email address").max(254),
  message: z.string().trim().min(10, "Message must be at least 10 characters").max(4000),
});

export type ContactInput = z.infer<typeof contactSchema>;

export function selectFeaturedProducts<T extends { stock: number }>(
  products: readonly T[],
  limit = 6,
): T[] {
  const inStock = products.filter((p) => p.stock > 0);
  const outOfStock = products.filter((p) => p.stock <= 0);
  return [...inStock, ...outOfStock].slice(0, limit);
}
