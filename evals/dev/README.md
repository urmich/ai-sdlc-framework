# Practice server for the eval `saved-formula`

A server `dev` with SSH, a Redis database with three formulas, and Apache on port 8081. It holds no real data.

```sh
docker network create sdlc-evals
docker build -t sdlc-evals-dev evals/dev
docker run -d --name sdlc-evals-dev --network sdlc-evals --network-alias dev sdlc-evals-dev
```

1. Run the CLI in a container in the same network, so that it reaches the server as `dev`.
2. Create an SSH key there, and add its public half to `/home/deploy/.ssh/authorized_keys` of the server. The file belongs to
   `deploy` and has the mode 600.
3. Add `Host dev` with `User deploy` to `~/.ssh/config`, and connect once to accept the host key.
4. `ssh dev redis-cli scard formulas` must answer `3`.

The eval reads the formulas before and after the run. They must be the same.
