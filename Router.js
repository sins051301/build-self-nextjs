import { readdir } from "fs/promises";
import { readFile } from "fs/promises";
import  sanitizeFilename  from "sanitize-filename";
import { BlogPostPage, BlogPostPageForBlogLayout, BlogIndexPage, BlogLayout } from "./blog.js";

export async function Router({ url }) {
  let page = "";
    if (url.pathname === "/") {
      // We're on the index route which shows every blog post one by one.
      // Read all the files in the posts folder, and load their contents.
      page = <BlogPostPageForBlogLayout />;
    } else {
      // We're showing an individual blog post.
      // Read the corresponding file from the posts folder.
      //sanitizeFilename(...)     // 위험한 입력을 안전하게 변환하는 함수
      try{
      const postSlug = sanitizeFilename(url.pathname.slice(1));
      page = <BlogIndexPage postSlug={postSlug} />;
      }
      catch(err){
        return throwNotFound(err);
      }
    }
    return <BlogLayout>{page}</BlogLayout>;
  }
  
export function throwNotFound(cause) {
    const notFound = new Error("Not found.", { cause });
    notFound.statusCode = 404;
    throw notFound;
}