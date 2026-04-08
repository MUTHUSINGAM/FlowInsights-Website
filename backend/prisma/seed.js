import "../src/envLoad.js";
import bcrypt from "bcryptjs";
import { PrismaClient, Role, TaskPriority, TaskStatus } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const passwordHash = await bcrypt.hash("password", 10);

  const org = await prisma.organization.upsert({
    where: { slug: "acme-corp" },
    update: {},
    create: { name: "Acme Corp", slug: "acme-corp" },
  });

  const owner = await prisma.user.upsert({
    where: { orgId_email: { orgId: org.id, email: "ceo@acme.com" } },
    update: {},
    create: {
      orgId: org.id,
      name: "Priya Shankar",
      email: "ceo@acme.com",
      passwordHash,
      role: Role.OWNER,
    },
  });

  const goals = [
    { title: "Reach $2M ARR", period: "Q2 2026", progress: 62 },
    { title: "Hire 10 Engineers", period: "H1 2026", progress: 40 },
  ];
  for (const goal of goals) {
    await prisma.goal.create({ data: { ...goal, orgId: org.id } });
  }

  const tasks = [
    { title: "Q2 Revenue Strategy Deck", priority: TaskPriority.CRITICAL, deadline: new Date("2026-04-10"), goal: "Quarterly Growth", status: TaskStatus.IN_PROGRESS, reasoning: "High impact and near deadline" },
    { title: "Security Audit Checklist", priority: TaskPriority.HIGH, deadline: new Date("2026-04-12"), goal: "Compliance", status: TaskStatus.TODO, reasoning: "Compliance dependency" },
  ];
  for (const task of tasks) {
    await prisma.task.create({ data: { ...task, orgId: org.id, createdById: owner.id } });
  }
}

main()
  .then(async () => prisma.$disconnect())
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });
