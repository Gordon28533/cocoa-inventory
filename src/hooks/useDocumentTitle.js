import { useEffect } from "react";
import { APP_NAME } from "../config/constants.js";

/* APP_NAME used to be declared here as well as in config/constants.js, with a
   DIFFERENT value — the constant said "Cocoa Inventory" while every browser
   tab said "Enterprise Inventory System". The constants file was the dead one,
   so renaming the product there changed nothing on screen. One definition now,
   imported, exactly as that file's own header asks. */

const buildDocumentTitle = (pageTitle) => {
  const normalizedTitle = String(pageTitle || "").trim();

  if (!normalizedTitle) {
    return APP_NAME;
  }

  return `${normalizedTitle} | ${APP_NAME}`;
};

const useDocumentTitle = (pageTitle) => {
  useEffect(() => {
    const previousTitle = document.title;
    document.title = buildDocumentTitle(pageTitle);

    return () => {
      document.title = previousTitle;
    };
  }, [pageTitle]);
};

export default useDocumentTitle;
