/** Role title and scope of work for the VTU offer letter, chosen by the designation (the program picked by the admin). */
export type VtuScope = { role: string; scope: string[] }

const FULL_STACK_AI: VtuScope = {
  role: "Full Stack with AI Developer Intern (GenAI & Robotics)",
  scope: [
    "Designing and building web applications, covering front-end interfaces, back-end APIs and databases.",
    "Integrating Generative AI features, such as LLM-based chatbots and prompt engineering, into applications.",
    "Developing and testing software for robotics and automation use cases.",
    "Working with data: collection, cleaning, analysis, visualisation and building basic machine learning models.",
    "Deploying applications on the cloud using Git and CI/CD, and documenting and presenting your work.",
  ],
}

const SCOPES: { match: RegExp; role: string; scope: string[] }[] = [
  { match: /full\s*stack\s*with\s*ai|genai\s*&\s*robotics/i, ...FULL_STACK_AI },
  { match: /python/i, role: "Python Full Stack Developer Intern", scope: [
    "Building responsive front-end interfaces and server-side applications using Python (Django / Flask).",
    "Designing REST APIs and working with relational and NoSQL databases.",
    "Writing clean, tested and documented code, and reviewing it with your mentor.",
    "Using Git for version control and taking part in code reviews.",
    "Deploying the application to the cloud and presenting the finished project.",
  ] },
  { match: /java/i, role: "Java Full Stack Developer Intern", scope: [
    "Developing back-end services using Java and Spring Boot, with front-end screens in HTML, CSS, JavaScript or React.",
    "Designing REST APIs and working with SQL databases through JPA / Hibernate.",
    "Writing unit tests and documenting the code you build.",
    "Using Git and CI/CD to build, test and release the application.",
    "Deploying the application and presenting the finished project.",
  ] },
  { match: /analytics|data\s*science/i, role: "Data Analytics Intern", scope: [
    "Collecting, cleaning and preparing data from files, databases and APIs.",
    "Analysing data with Python, SQL and Excel to find patterns and answer business questions.",
    "Building dashboards and charts (Power BI / Tableau / Python) that explain the findings.",
    "Building and evaluating basic machine learning models.",
    "Writing reports and presenting your insights to the team.",
  ] },
  { match: /\bai\b|machine\s*learning|\bml\b|generative/i, role: "AI & Machine Learning Intern", scope: [
    "Preparing and cleaning datasets for machine learning projects.",
    "Training, testing and improving machine learning and deep learning models using Python.",
    "Building Generative AI features, such as LLM-based chatbots, with prompt engineering.",
    "Packaging models behind simple APIs so that applications can use them.",
    "Documenting experiments and presenting your results.",
  ] },
  { match: /azure/i, role: "Microsoft Azure Cloud Intern", scope: [
    "Creating and managing Azure resources such as virtual machines, storage, networks and App Services.",
    "Setting up identity, access and security using Microsoft Entra ID and role-based access control.",
    "Deploying applications and monitoring them with Azure Monitor.",
    "Automating deployments with Git, Azure DevOps pipelines and infrastructure as code.",
    "Documenting the architecture and presenting your work.",
  ] },
  { match: /aws|cloud/i, role: "Cloud Computing (AWS) Intern", scope: [
    "Creating and managing AWS resources such as EC2, S3, VPC, IAM and RDS.",
    "Designing simple, secure and cost-aware cloud architectures.",
    "Deploying applications and monitoring them with CloudWatch.",
    "Automating deployments with Git, CI/CD and infrastructure as code.",
    "Documenting the architecture and presenting your work.",
  ] },
  { match: /devops/i, role: "DevOps Intern", scope: [
    "Using Git and branching workflows to manage source code.",
    "Building CI/CD pipelines that build, test and deploy applications automatically.",
    "Packaging applications with Docker and running them on Kubernetes.",
    "Provisioning infrastructure as code with tools such as Terraform, and setting up monitoring and logging.",
    "Documenting the pipeline and presenting your work.",
  ] },
  { match: /ui\s*\/?\s*ux|design/i, role: "UI/UX Design Intern", scope: [
    "Researching users and turning their needs into user flows and wireframes.",
    "Designing high-fidelity screens and clickable prototypes in Figma.",
    "Following design systems, accessibility and responsive design practices.",
    "Testing designs with users and improving them from feedback.",
    "Handing designs over to developers and presenting your work.",
  ] },
  { match: /web/i, role: "Web Development Intern", scope: [
    "Building responsive web pages using HTML, CSS and JavaScript.",
    "Developing interactive front-end features with a modern framework such as React.",
    "Connecting the front end to back-end APIs and databases.",
    "Testing the website on different browsers and devices, and fixing issues.",
    "Using Git, deploying the website and presenting your work.",
  ] },
  { match: /cyber|security/i, role: "Cyber Security Intern", scope: [
    "Learning network, system and application security fundamentals.",
    "Finding and reporting vulnerabilities in test applications using tools such as Nmap, Burp Suite and Wireshark.",
    "Monitoring logs and alerts, and identifying suspicious activity.",
    "Applying secure configuration and access-control practices.",
    "Writing security reports and presenting your findings.",
  ] },
]

/** The programs offered in the VTU tab's picker. */
export const VTU_PROGRAMS = ["Full Stack with AI Developer (GenAI & Robotics)", "Data Analytics", "Python Full Stack Development", "Java Full Stack Development", "AI & Machine Learning", "Cloud Computing (AWS)", "Microsoft Azure", "DevOps", "UI/UX Design", "Web Development", "Cyber Security"]

/** Role and scope for a designation. Anything unknown gets a general scope that names the designation. */
export function vtuScope(designation: string): VtuScope {
  const d = String(designation ?? "").trim()
  // Only the programs in the picker get a ready-made scope. Anything the admin types in "Other" is used exactly as typed,
  // so words like "AI" or "Python" inside a custom position never switch it to a different program.
  const norm = (x: string) => x.toLowerCase().replace(/\s+/g, " ").trim()
  const hit = VTU_PROGRAMS.some((n) => norm(n) === norm(d)) ? SCOPES.find((s) => s.match.test(d)) : undefined
  if (hit) return { role: hit.role, scope: hit.scope }
  const base = d || "Software"
  return {
    role: /intern$/i.test(base) ? base : `${base} Intern`,
    scope: [
      `Working on live projects in ${base}, guided by a mentor.`,
      "Applying your technical knowledge to design, build and test practical tasks.",
      "Using Git and standard tools to collaborate with the team.",
      "Documenting your work and sharing progress regularly.",
      "Presenting the finished project at the end of the internship.",
    ],
  }
}

