import { readFile, readdir } from "fs/promises";
import { throwNotFound } from "./Router.js";
import { Counter } from "./Counter.js";

export function BlogPostPage({ postContent, author }) {
    return (
      <html>
        <head>
          <title>My blog</title>
        </head>
        <body>
          <nav>
            <a href="/">Home</a>
            <hr />
          </nav>
          <article>
            {postContent}
          </article>
          <Footer author={author} />
        </body>
      </html>
    );
  }
  
  function Footer({ author }) {
    return (
      <footer>
        <hr />
        <p>
          <i>
            (c) {author} {new Date().getFullYear()}
          </i>
        </p>
      </footer>
    );
  }

 export function BlogLayout({ children }) {
    const author = "Jae Doe";
    return (
      <html>
        <head>
          <title>My blog</title>
        </head>
        <body>
          <nav>
            <a href="/">Home</a>
            <hr />
            <input />
            <Counter />
            <hr />
          </nav>
          <main>
            {children}
          </main>
          <Footer author={author} />
          <script src="/client.js"></script>
        </body>
      </html>
    );
  }


export async function BlogPostPageForBlogLayout() {
      const postFiles = await readdir("./posts");
      const postSlugs = postFiles.map((file) => file.slice(0, file.lastIndexOf(".")));
      const postContents = await Promise.all(
        postSlugs.map((postSlug) =>
          readFile("./posts/" + postSlug + ".txt", "utf8")
        )
      );
    return (
      <section>
      <h1>Welcome to my blog</h1>
      <div>
        {postSlugs.map((postSlug, index) => (
          <section key={postSlug}>
            <h2>
              <a href={"/" + postSlug}>{postSlug}</a>
            </h2>
            <article>{postContents[index]}</article>
          </section>
        ))}
      </div>
      </section>
    );
  }

export async function BlogIndexPage({ postSlug }) {
  let contents = "";
  try {
    contents = await readFile("./posts/" + postSlug + ".txt", "utf8");
  } catch (err) {
    throwNotFound(err);
  }
    return (
      <div>
        <h2>
          <a href={"/" + postSlug}>{postSlug}</a>
        </h2>
        <article>{contents}</article>
      </div>
    );
  }
