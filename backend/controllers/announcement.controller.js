const MAX_TITLE_LENGTH = 150;
const MAX_BODY_LENGTH = 3000;

const formatAnnouncement = (item) => ({
  id: item.id,
  title: item.title,
  body: item.body,
  created_at: item.created_at,
  author_name: item.creator?.name ?? "PeopleDesk",
});

export const getAnnouncements = async (req, res) => {
  try {
    const announcements = await req.db.announcements.findMany({
      orderBy: [{ created_at: "desc" }, { id: "desc" }],
      take: 10,
      include: { creator: { select: { name: true } } },
    });
    return res.status(200).json({ announcements: announcements.map(formatAnnouncement) });
  } catch (error) {
    console.error("Get announcements error:", error);
    return res.status(500).json({ message: "Couldn't load announcements" });
  }
};

export const createAnnouncement = async (req, res) => {
  if (!["hr", "manager"].includes(req.user.role)) {
    return res.status(403).json({ message: "Only HR and managers can post announcements" });
  }

  const title = typeof req.body?.title === "string" ? req.body.title.trim() : "";
  const body = typeof req.body?.body === "string" ? req.body.body.trim() : "";
  if (!title || title.length > MAX_TITLE_LENGTH) {
    return res.status(400).json({ message: `Title is required and must be at most ${MAX_TITLE_LENGTH} characters` });
  }
  if (!body || body.length > MAX_BODY_LENGTH) {
    return res.status(400).json({ message: `Message is required and must be at most ${MAX_BODY_LENGTH} characters` });
  }

  try {
    const announcement = await req.db.announcements.create({
      data: { title, body, created_by: req.user.userId },
      include: { creator: { select: { name: true } } },
    });
    return res.status(201).json({ message: "Announcement posted", announcement: formatAnnouncement(announcement) });
  } catch (error) {
    console.error("Create announcement error:", error);
    return res.status(500).json({ message: "Couldn't post the announcement" });
  }
};
