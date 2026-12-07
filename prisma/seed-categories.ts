import { PrismaClient } from "@prisma/client";
import { syncCategoryTree } from "./category-tree";

// Updates only the category tree (no demo users, products or orders), so it is
// safe to run against the live database: `npm run seed:categories`.
const prisma = new PrismaClient();

async function main() {
  console.log("Syncing categories...");
  const ids = await syncCategoryTree(prisma);
  console.log(`Done: ${ids.size} categories in the tree.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
