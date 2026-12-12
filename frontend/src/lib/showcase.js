export const SHOWCASE_14_DAY_USERS = ["stu-ananya", "mm-diya", "me-arjun", "fe-aarav"];
export const SHOWCASE_7_DAY_USERS = ["stu-rohan", "mm-aarav", "me-riya", "fe-meher"];

export const is14DayShowcase = (userOrId) => {
  const id = typeof userOrId === "string" ? userOrId : userOrId?.id;
  return userOrId?.showcase === "14d" || SHOWCASE_14_DAY_USERS.includes(id);
};

export const is7DayShowcase = (userOrId) => {
  const id = typeof userOrId === "string" ? userOrId : userOrId?.id;
  return userOrId?.showcase === "7d" || SHOWCASE_7_DAY_USERS.includes(id);
};

export const isShowcaseUser = (userOrId) => is14DayShowcase(userOrId) || is7DayShowcase(userOrId);
