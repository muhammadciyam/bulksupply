import { readFileSync } from "fs";
import { PrismaClient } from "@prisma/client";
const p = new PrismaClient();
const ids: string[] = JSON.parse(readFileSync(process.argv[2], "utf8"));
p.deal.deleteMany({ where: { id: { in: ids } } }).then(async (r) => console.log("deleted", r.count, "left in table", await p.deal.count())).finally(() => p.$disconnect());
