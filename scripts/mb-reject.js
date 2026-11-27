require("dotenv").config({ path: ".env" });
const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();
(async () => {
  const p = await prisma.project.update({
    where: { id: "cmwlfpphk0001cgakzwszgmrw" },
    data: { status: "REJECTED" },
    select: { title: true, status: true },
  });
  console.log(JSON.stringify(p));
  await prisma.$disconnect();
})();
