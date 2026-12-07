import { useEffect } from "react";
import { APP_NAME } from "../config/constants.js";

/* APP_NAME used to be declared here as well as in config/constants.js, with a
   DIFFERENT value, so the constant and the browser tab disagreed and renaming
   the product in the constants file changed nothing on screen. One definition
   now, imported, exactly as that file's own header asks — which is why the
   rename to "CMC Inventory" took a single line. */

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
