/**
 * 自动生成：来源 vbot-controld api/openapi.yaml，请勿手改。
 * 重新生成：pnpm gen:api
 */
export interface paths {
    "/healthz": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** 服务健康检查 */
        get: operations["getHealthz"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/auth/config": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** 获取认证配置（OIDC / 本地登录开关） */
        get: operations["getAuthConfig"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/auth/login": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** 发起 OIDC / SSO 登录重定向 */
        get: operations["startAuthLogin"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/auth/oidc/login": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** 发起 OIDC 登录重定向（别名） */
        get: operations["startOidcLogin"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/auth/local/login": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** 本地用户名密码登录 */
        post: operations["localLogin"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/auth/refresh": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** 刷新访问令牌 */
        post: operations["refreshAuthToken"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/auth/logout": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** 登出当前会话 */
        post: operations["logoutAuth"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/auth/logout-all": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** 吊销当前用户全部登录会话 */
        post: operations["logoutAllSessions"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/auth/callback": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** OIDC 登录回调 */
        get: operations["authCallback"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/auth/oidc/callback": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** OIDC 登录回调（别名） */
        get: operations["oidcCallback"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/auth/token/exchange": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** 使用外部 OIDC id_token 换取平台 JWT 令牌 */
        post: operations["exchangeAuthToken"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/auth/mcp/oauth/callback": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** MCP 应用 OAuth 授权回调 */
        get: operations["mcpOAuthCallback"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/auth/me": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** 获取当前登录用户信息（账号被禁用时仍可查询状态） */
        get: operations["getAuthMe"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/auth/password": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** 修改本地登录密码 */
        post: operations["changePassword"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/user/facts": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** 获取用户档案事实 */
        get: operations["listUserFacts"];
        /** 更新用户档案事实 */
        put: operations["setUserFacts"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/user/usage": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** 查询用户用量汇总（按 purpose 分类） */
        get: operations["getUserUsage"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/user/llm": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** 获取用户个人 LLM 网关配置与就绪状态 */
        get: operations["getUserLLM"];
        /** 保存用户个人 LLM 网关配置 */
        put: operations["saveUserLLM"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/user/llm/probe": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** 探测个人 LLM 网关可用模型列表 */
        post: operations["probeUserLLMModels"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/llm/models": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** 获取平台模型目录与默认模型 */
        get: operations["listLLMModels"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/pending": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** 聚合当前用户全部员工的待处理待办（approval / question / takeover） */
        get: operations["listPendingActions"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/sessions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** 列出当前用户所有员工常驻会话 */
        get: operations["listSessions"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/sessions/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** 获取单个常驻会话摘要 */
        get: operations["getSession"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/sessions/{id}/events": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * 订阅会话 SSE 实时事件流
         * @description 按标准 Server-Sent Events（`text/event-stream`）格式推送 `event: session.event`。
         *     - 持久事件附带 `id: <seq>`，瞬态事件（如 `message_delta`、`activity`）不写 `id:`。
         *     - 每 18 秒发送 `: ping\n\n` 保活心跳。
         *     - 断线重连优先读取 `Last-Event-ID` 请求头，其次读取 `?after_seq=`；传 `?mode=live` 或 `?after_seq=latest` 仅订阅实时流。
         */
        get: operations["streamSessionEvents"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/sessions/{id}/history": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** 获取主聊天视图初始化快照 */
        get: operations["getSessionHistory"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/sessions/{id}/notes": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** 获取员工当前工作笔记 */
        get: operations["getSessionNotes"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/sessions/{id}/stream": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** 按需展开查看完整消息流（含模型思考、工具调用明细与后台任务） */
        get: operations["getSessionStream"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/sessions/{id}/export": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** 导出会话聊天记录（Markdown 下载或 JSON） */
        get: operations["exportSession"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/sessions/{id}/turns": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** 投递用户消息至员工收件箱并唤醒 Loop */
        post: operations["submitTurn"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/sessions/{id}/turns/cancel": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** 取消当前运行步（跨 Pod 生效） */
        post: operations["cancelTurn"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/sessions/{id}/queue/{inboxID}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** 取消尚未认领的排队消息或未来提醒 */
        delete: operations["removeQueuedMessage"];
        options?: never;
        head?: never;
        /** 修改未认领的排队消息文本 */
        patch: operations["updateQueuedMessage"];
        trace?: never;
    };
    "/api/v1/sessions/{id}/queue": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** 清空待消费的用户排队消息 */
        delete: operations["clearSessionQueue"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/sessions/{id}/tasks": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** 查询会话最近 50 条后台任务 */
        get: operations["listSessionTasks"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/sessions/{id}/tasks/{handle}/cancel": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** 取消指定后台任务 */
        post: operations["cancelSessionTask"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/actions/{actionID}/approve": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** 审批 `approval` 类型待办动作 */
        post: operations["approveAction"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/actions/{actionID}/answer": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** 回答 `question` 类型结构化提问待办 */
        post: operations["answerQuestionAction"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/bots/templates": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** 获取内置员工模板列表 */
        get: operations["listBotTemplates"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/bots/import-spec": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** 从规格 JSON 导入创建员工 */
        post: operations["importBotSpec"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/bots": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** 列出当前用户员工花名册 */
        get: operations["listBots"];
        put?: never;
        /** 创建员工并自动初始化 1:1 常驻会话 */
        post: operations["createBot"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/bots/{botID}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** 删除员工并级联清理常驻会话 */
        delete: operations["deleteBot"];
        options?: never;
        head?: never;
        /** 更新员工配置 */
        patch: operations["updateBot"];
        trace?: never;
    };
    "/api/v1/bots/{botID}/onboarding": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** 触发员工入职引导 */
        post: operations["startBotOnboarding"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/bots/{botID}/chats": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** 列出员工可导出对话消息摘要 */
        get: operations["listBotChats"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/bots/{botID}/spec": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** 导出员工规格定义 */
        get: operations["exportBotSpec"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/bots/{botID}/authorizations": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** 查询员工入职免审授权及可授权范围 */
        get: operations["listBotAuthorizations"];
        /** 保存员工入职免审授权（全量替换） */
        put: operations["saveBotAuthorizations"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/bots/{botID}/grants": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** 查询员工可使用的连接器授权 */
        get: operations["listBotGrants"];
        /** 保存员工连接器授权 */
        put: operations["saveBotGrants"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/bots/{botID}/usage": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** 查询员工 Token 用量与预算 */
        get: operations["getBotUsage"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/bots/{botID}/usage/limit": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /** 设置员工日 Token 预算上限 */
        put: operations["setBotUsageLimit"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/bots/{botID}/schedules": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** 查询员工例行任务与未来提醒 */
        get: operations["listBotSchedules"];
        /** 创建或更新员工例行任务 */
        put: operations["saveBotSchedule"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/bots/{botID}/schedules/{scheduleID}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** 删除员工例行任务 */
        delete: operations["deleteBotSchedule"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/bots/{botID}/schedules/{scheduleID}/run": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** 立即触发执行一次例行任务 */
        post: operations["runBotScheduleNow"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/bots/{botID}/deliverables": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** 列出员工交付物 */
        get: operations["listBotDeliverables"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/deliverables/{id}/content": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** 预览或下载交付物内容（支持 `?format=json` 或二进制流） */
        get: operations["getDeliverableContent"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/deliverables/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** 删除交付物 */
        delete: operations["deleteDeliverable"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/bots/{botID}/export-draft": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** 查询员工导出草稿 */
        get: operations["getBotExportDraft"];
        put?: never;
        /** 创建员工导出/分享草稿 */
        post: operations["createBotExportDraft"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/bots/{botID}/share": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** 查询员工当前分享状态 */
        get: operations["getBotShare"];
        put?: never;
        /** 发布员工分享链接/卡片 */
        post: operations["publishBotShare"];
        /** 撤销员工分享 */
        delete: operations["revokeBotShare"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/shares/{token}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** 预览员工分享内容 */
        get: operations["previewBotShare"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/shares/{token}/import": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** 从分享码导入创建员工 */
        post: operations["importBotShare"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/market/templates": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** 列出集市员工模板 */
        get: operations["listMarketTemplates"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/market/templates/{id}/import": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** 从集市模板导入创建员工 */
        post: operations["importMarketTemplate"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/bots/{botID}/memories": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** 列出员工个人记忆（支持包含已归档冷记忆） */
        get: operations["listBotMemories"];
        put?: never;
        /** 新增员工个人记忆 */
        post: operations["createBotMemory"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/bots/{botID}/memories/journal": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** 查询员工记忆变更日志 */
        get: operations["listBotMemoryJournal"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/bots/{botID}/memories/tidy": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** 手动触发员工记忆整理 */
        post: operations["tidyBotMemories"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/bots/{botID}/memories/{memoryID}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** 删除员工单条个人记忆 */
        delete: operations["deleteBotMemory"];
        options?: never;
        head?: never;
        /** 改写员工单条个人记忆 */
        patch: operations["replaceBotMemory"];
        trace?: never;
    };
    "/api/v1/team-memories": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** 列出团队共享记忆 */
        get: operations["listTeamMemories"];
        put?: never;
        /** 新增团队共享记忆 */
        post: operations["createTeamMemory"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/team-memories/journal": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** 查询团队共享记忆变更日志 */
        get: operations["listTeamMemoryJournal"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/team-memories/{memoryID}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** 删除单条团队共享记忆 */
        delete: operations["deleteTeamMemory"];
        options?: never;
        head?: never;
        /** 改写单条团队共享记忆 */
        patch: operations["replaceTeamMemory"];
        trace?: never;
    };
    "/api/v1/memory-journal/{id}/undo": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** 撤销单条记忆变更日志记录 */
        post: operations["undoMemoryJournal"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/machine": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** 查询云端办公电脑状态 */
        get: operations["getMachineStatus"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/machine/wake": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** 唤醒云端办公电脑 */
        post: operations["wakeMachine"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/machine/desktop/session": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** 签发云电脑 noVNC 远程桌面启动会话 */
        post: operations["createMachineDesktopSession"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/machine/desktop/launch": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** 校验桌面启动票据、下发会话 Cookie 并重定向至 noVNC 页面 */
        get: operations["launchMachineDesktop"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/sandboxes": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** 列出当前用户的沙箱实例 */
        get: operations["listSandboxes"];
        put?: never;
        /** 申请分配云端沙箱实例 */
        post: operations["provisionSandbox"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/sandboxes/{sandboxID}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** 释放沙箱实例 */
        delete: operations["releaseSandbox"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/runners": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** 列出当前用户可见的在线 Runner */
        get: operations["listRunners"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/workspaces/files": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** 获取指定 Runner 的工作区文件树快照 */
        get: operations["listWorkspaceFiles"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/workspaces/file": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** 读取指定 Runner 工作区内的文件内容 */
        get: operations["readWorkspaceFile"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/bots/{botID}/upload": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** 上传文件至员工工作区（支持 raw、multipart 或 JSON base64，≤10MB） */
        post: operations["uploadBotWorkspaceFilePost"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/bots/{botID}/takeover": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** 查询远程桌面接管租约状态 */
        get: operations["getTakeoverStatus"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/bots/{botID}/takeover/acquire": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** 获取远程桌面接管租约 */
        post: operations["acquireTakeover"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/bots/{botID}/takeover/touch": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** 续期远程桌面接管租约 */
        post: operations["touchTakeover"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/bots/{botID}/takeover/release": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** 交还远程桌面控制权并完成 `takeover` 待办 */
        post: operations["releaseTakeover"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/devices": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** 列出用户名下的桌面端 `desktop_local` 设备及授权档位 */
        get: operations["listDevices"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/devices/{runnerID}/grant": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /** 修改本机设备 4 档授权档位或显示名 */
        put: operations["setDeviceGrant"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/devices/{runnerID}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** 解绑离线旧设备记录 */
        delete: operations["deleteDevice"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/devices/{runnerID}/rules": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** 删除设备级单条“始终允许”放行规则 */
        delete: operations["deleteDeviceRule"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ecosystem/connections": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** 列出已配置的生态连接器 */
        get: operations["listEcosystemConnections"];
        /** 创建或更新生态连接器 */
        put: operations["saveEcosystemConnection"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ecosystem/connections/{id}/test": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** 测试已保存连接器的连通性 */
        post: operations["testEcosystemConnectionByID"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ecosystem/connections/test": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** 测试未保存连接器参数的连通性 */
        post: operations["testEcosystemConnectionDraft"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ecosystem/connections/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** 删除生态连接器 */
        delete: operations["deleteEcosystemConnection"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/ecosystem/connections/{id}/tools": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** 列出连接器暴露的工具清单 */
        get: operations["listEcosystemConnectionTools"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/apps/catalog": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** 列出应用市场目录 */
        get: operations["listAppsCatalog"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/apps/catalog/{appID}/connect": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** 连接应用目录中的指定应用 */
        post: operations["connectCatalogApp"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/apps/oauth/start": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** 发起应用 OAuth 授权流程 */
        post: operations["startAppOAuth"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/apps/device/start": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** 发起应用 Device Code 授权流程 */
        post: operations["startAppDeviceFlow"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/apps/device/{flowID}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** 轮询应用 Device Code 授权状态 */
        get: operations["getAppDeviceFlowStatus"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/apps/device/{flowID}/cancel": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** 取消应用 Device Code 授权流程 */
        post: operations["cancelAppDeviceFlow"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/skills": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** 列出技能清单 */
        get: operations["listSkills"];
        /** 创建或更新技能 */
        put: operations["saveSkill"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/skills/by-name/{name}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** 按名称获取技能详情 */
        get: operations["getSkillByName"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/skills/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** 按 ID 获取技能详情 */
        get: operations["getSkill"];
        put?: never;
        post?: never;
        /** 删除技能 */
        delete: operations["deleteSkill"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/skills/{id}/undo": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** 回滚技能至上一版本 */
        post: operations["undoSkill"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/channels": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** 列出已启用的消息通道适配器与当前用户绑定状态 */
        get: operations["listChannels"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/channels/{channel}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** 查询指定消息通道的绑定与在线状态 */
        get: operations["getChannelStatus"];
        /** 配置指定消息通道的凭据与参数（透传外部通道适配器） */
        put: operations["configureChannel"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/channels/{channel}/bind-code": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** 生成指定消息通道的一次性账号绑定码 */
        post: operations["generateChannelBindCode"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/channels/{channel}/away": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /** 设置指定消息通道的离开/自动推送开关 */
        put: operations["setChannelAwayMode"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/channels/{channel}/push-policy": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        /** 设置指定消息通道的延迟推送策略 */
        put: operations["setChannelPushPolicy"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/channels/{channel}/scan": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** 发起指定消息通道的扫码/快捷接入引导流程 */
        post: operations["startChannelScan"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/channels/{channel}/scan/{flowID}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** 查询指定消息通道的扫码/快捷接入进度 */
        get: operations["getChannelScanStatus"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/channel-gateway/{channel}/inbound/message": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** 通道适配器上行私聊消息（HMAC-SHA256 签名鉴权） */
        post: operations["channelGatewayInboundMessage"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/channel-gateway/{channel}/inbound/approval": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** 通道适配器上行审批决定（HMAC-SHA256 签名鉴权，严格白名单） */
        post: operations["channelGatewayInboundApproval"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/channel-gateway/{channel}/inbound/question": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** 通道适配器上行提问回答（HMAC-SHA256 签名鉴权） */
        post: operations["channelGatewayInboundQuestion"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/channel-gateway/{channel}/inbound/redeem-bind-code": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** 通道适配器上行核销一次性配对码（HMAC-SHA256 签名鉴权） */
        post: operations["channelGatewayInboundRedeemBindCode"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/channel-gateway/{channel}/inbound/onboarding-connected": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** 通道适配器回调通知用户快捷接入已完成（HMAC-SHA256 签名鉴权） */
        post: operations["channelGatewayInboundOnboardingConnected"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/remote-workspaces": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** 列出远程开发工作区 */
        get: operations["listRemoteWorkspaces"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/remote-workspaces/{id}/wake": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** 唤醒远程开发工作区 */
        post: operations["wakeRemoteWorkspace"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/remote-tasks": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** 列出远程异步任务 */
        get: operations["listRemoteTasks"];
        put?: never;
        /** 派发新的远程异步任务 */
        post: operations["dispatchRemoteTask"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/remote-tasks/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** 查询单个远程异步任务详情 */
        get: operations["getRemoteTask"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/remote-tasks/{id}/steer": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** 向运行中的远程任务追加引导指令 */
        post: operations["steerRemoteTask"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/remote-tasks/{id}/approve": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** 审批远程任务等待中的操作 */
        post: operations["approveRemoteTask"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/remote-tasks/{id}/cancel": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** 取消远程任务 */
        post: operations["cancelRemoteTask"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/coder/workspaces": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** 列出远程开发工作区（兼容别名） */
        get: operations["listCoderWorkspaces"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/coder/workspaces/{id}/wake": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** 唤醒远程开发工作区（兼容别名） */
        post: operations["wakeCoderWorkspace"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/vcoder/tasks": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** 列出远程任务（兼容别名） */
        get: operations["listVCoderTasks"];
        put?: never;
        /** 派发新的远程任务（兼容别名） */
        post: operations["dispatchVCoderTask"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/vcoder/tasks/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** 查询单个远程任务详情（兼容别名） */
        get: operations["getVCoderTask"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/vcoder/tasks/{id}/steer": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** 向运行中的远程任务追加引导指令（兼容别名） */
        post: operations["steerVCoderTask"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/vcoder/tasks/{id}/approve": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** 审批远程任务等待中的操作（兼容别名） */
        post: operations["approveVCoderTask"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/vcoder/tasks/{id}/cancel": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** 取消远程任务（兼容别名） */
        post: operations["cancelVCoderTask"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/overview": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** 获取平台管理概览 */
        get: operations["getAdminOverview"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/system/status": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** 获取系统运行状态、配额、汇总指标与用量排行 */
        get: operations["getAdminSystemStatus"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/machines": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** 获取全平台云电脑与在线 Runner 列表 */
        get: operations["listAdminMachines"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/settings": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** 读取平台配额与运行时配置 */
        get: operations["getAdminSettings"];
        /** 保存平台配额配置并立即生效 */
        put: operations["saveAdminSettings"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/operations": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** 获取全平台定时任务、后台任务与待处理动作列表 */
        get: operations["listAdminOperations"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/audit-logs": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** 查询管理后台审计日志 */
        get: operations["listAdminAuditLogs"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/hub": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** 获取 Hub 远程同步状态 */
        get: operations["getAdminHubStatus"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/hub/sync": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** 立即从 GitHub 拉取 Hub 并同步（内容未变化也会执行；另一次同步进行中或设置在同步期间被修改返回 409，未配置仓库返回 400） */
        post: operations["syncAdminHub"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/hub/settings": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** 获取 Hub 远程同步设置（令牌只返回是否已配置） */
        get: operations["getAdminHubSettings"];
        /** 保存 Hub 远程同步设置（立即生效；更换仓库时自动清除旧令牌） */
        put: operations["saveAdminHubSettings"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/users": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** 创建本地用户账号 */
        post: operations["createAdminUser"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/users/{userID}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** 删除本地用户账号 */
        delete: operations["deleteAdminUser"];
        options?: never;
        head?: never;
        /** 更新用户账号属性（禁用/启用/角色/重置密码等） */
        patch: operations["updateAdminUser"];
        trace?: never;
    };
    "/api/v1/admin/users/{userID}/revoke-sessions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** 强制吊销指定用户全部会话 */
        post: operations["revokeAdminUserSessions"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/machines/{id}/control": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** 管理操作指定云电脑（启动或停止） */
        post: operations["controlAdminMachine"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/skills": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** 列出平台全局技能 */
        get: operations["listAdminSkills"];
        /** 创建或更新平台全局技能 */
        put: operations["saveAdminSkill"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/skills/{id}/toggle": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** 启用或停用平台全局技能 */
        post: operations["toggleAdminSkill"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/skills/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** 删除平台全局技能 */
        delete: operations["deleteAdminSkill"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/mcp-catalog": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** 列出平台 MCP 应用目录 */
        get: operations["listAdminMCPCatalog"];
        /** 创建或更新平台 MCP 应用目录项 */
        put: operations["saveAdminMCPCatalogItem"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/mcp-catalog/{id}/toggle": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** 启用或停用平台 MCP 应用目录项 */
        post: operations["toggleAdminMCPCatalogItem"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/mcp-catalog/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** 删除平台 MCP 应用目录项 */
        delete: operations["deleteAdminMCPCatalogItem"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/market": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** 列出平台集市模板 */
        get: operations["listAdminMarketTemplates"];
        /** 创建或更新平台集市模板 */
        put: operations["saveAdminMarketTemplate"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/market/{id}/toggle": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** 启用或停用平台集市模板 */
        post: operations["toggleAdminMarketTemplate"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/market/import-batch": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** 批量导入平台集市模板 */
        post: operations["importAdminMarketBatch"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/market/{id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** 删除平台集市模板 */
        delete: operations["deleteAdminMarketTemplate"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/channels": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** 列出已注册的消息通道适配器 */
        get: operations["listAdminChannels"];
        /** 注册或更新消息通道适配器（热更新，无需重启 controld） */
        put: operations["saveAdminChannel"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/channels/{channel}/toggle": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** 启用或停用消息通道适配器 */
        post: operations["toggleAdminChannel"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/channels/{channel}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** 删除消息通道适配器 */
        delete: operations["deleteAdminChannel"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/remote-task-engines": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** 列出已注册的远程任务引擎 */
        get: operations["listAdminRemoteTaskEngines"];
        /** 注册或更新远程任务引擎（热更新，无需重启 controld） */
        put: operations["saveAdminRemoteTaskEngine"];
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/remote-task-engines/{engine}/toggle": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** 启用或停用远程任务引擎 */
        post: operations["toggleAdminRemoteTaskEngine"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/api/v1/admin/remote-task-engines/{engine}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post?: never;
        /** 删除远程任务引擎 */
        delete: operations["deleteAdminRemoteTaskEngine"];
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
}
export type webhooks = Record<string, never>;
export interface components {
    schemas: {
        JSONObject: {
            [key: string]: unknown;
        };
        OkResponse: {
            ok: boolean;
        };
        StatusOkResponse: {
            /** @constant */
            status: "ok";
        };
        DeletedResponse: {
            deleted: boolean;
        };
        CancelledResponse: {
            cancelled: boolean;
        };
        ToggleEnabledRequest: {
            enabled?: boolean;
        };
        ErrorBody: {
            /** @enum {string} */
            code: "invalid_argument" | "unauthorized" | "forbidden" | "not_found" | "conflict" | "quota_exceeded" | "internal_error";
            message: string;
            request_id?: string;
        };
        AuthConfigResponse: {
            sso_enabled: boolean;
            local_login_enabled: boolean;
            refresh_enabled: boolean;
            provider_name: string;
            auth_required: boolean;
            sandbox_pool_ready: boolean;
            /**
             * @description 服务端接受的最低客户端契约版本；客户端内置契约版本低于它时必须升级；未设置时不返回该字段，客户端跳过版本检查。
             * @example 3.0.0
             */
            min_client_contract?: string;
            /**
             * @description 仅在服务端回滚等应急场景下设置的最高客户端契约版本；未设置表示不设上限。客户端高于它时需等待服务端恢复，升级客户端无效。
             * @example 3.1.0
             */
            max_client_contract?: string;
        };
        LocalLoginRequest: {
            username: string;
            password: string;
        };
        LocalLoginResponse: {
            token: string;
            refresh_token: string;
            /** Format: int64 */
            expires_at: number;
            user_id: string;
            username: string;
            is_admin: boolean;
        };
        AuthRefreshRequest: {
            refresh_token: string;
        };
        AuthRefreshResponse: {
            token: string;
            refresh_token: string;
            /** Format: int64 */
            expires_at: number;
            user_id: string;
            username?: string;
            is_admin: boolean;
        };
        RevokeSessionsResponse: {
            ok: boolean;
            /** Format: int64 */
            revoked_sessions: number;
        };
        Principal: {
            user_id: string;
            email?: string;
            name?: string;
            sid?: string;
            runner_id?: string;
            /** Format: int64 */
            exp?: number;
        };
        TokenExchangeResponse: {
            token: string;
            refresh_token?: string;
            /** Format: int64 */
            expires_at?: number;
            principal: components["schemas"]["Principal"];
        };
        AuthMeResponse: {
            user_id: string;
            username?: string;
            email: string;
            name: string;
            is_admin: boolean;
            has_local_password: boolean;
            auth_enabled: boolean;
            sandbox_pool_ready: boolean;
            auth_source?: string;
        };
        UserFact: {
            key: string;
            value: string;
            /** Format: int64 */
            updated_at_ms: number;
        };
        UserLLMView: {
            context_window: number;
            user_id: string;
            /** @enum {string} */
            provider_kind: "anthropic" | "openai";
            base_url: string;
            has_api_key: boolean;
            key_mask?: string;
            default_model: string;
            enabled: boolean;
            /** Format: int64 */
            updated_at_ms: number;
            llm_ready: boolean;
        };
        SaveUserLLMInput: {
            context_window?: number;
            /** @enum {string} */
            provider_kind: "anthropic" | "openai";
            base_url?: string;
            api_key?: string;
            default_model?: string;
            enabled?: boolean;
        };
        CatalogModel: {
            id: string;
            name: string;
            tier: string;
            context_window: number;
            max_output_tokens: number;
        };
        ModelCatalogResult: {
            default_model: string;
            models: components["schemas"]["CatalogModel"][];
        };
        UsageRow: {
            key: string;
            name: string;
            deleted?: boolean;
            /** Format: int64 */
            input: number;
            /** Format: int64 */
            cache_read: number;
            /** Format: int64 */
            output: number;
            /** Format: int64 */
            total: number;
            /** Format: int64 */
            calls: number;
        };
        UsageCell: {
            purpose: string;
            bucket: string;
            bot_id: string;
            model: string;
            /** Format: int64 */
            input: number;
            /** Format: int64 */
            cache_read: number;
            /** Format: int64 */
            output: number;
            /** Format: int64 */
            total: number;
            /** Format: int64 */
            calls: number;
        };
        UserUsageReport: {
            range: string;
            tz_offset_minutes: number;
            by_hour: boolean;
            /** Format: int64 */
            since_ms: number;
            /** Format: int64 */
            until_ms?: number;
            totals: components["schemas"]["UsageRow"];
            by_time: components["schemas"]["UsageRow"][];
            by_model: components["schemas"]["UsageRow"][];
            by_purpose: components["schemas"]["UsageRow"][];
            by_bot: components["schemas"]["UsageRow"][];
            cells: components["schemas"]["UsageCell"][];
        };
        /** @enum {string} */
        SessionTurnStatus: "idle" | "running" | "awaiting_action";
        /** @enum {string} */
        ActivityPhase: "working" | "waiting_approval" | "waiting_question" | "waiting_takeover" | "idle";
        SessionView: {
            session_id: string;
            bot_id: string;
            runner_id: string;
            turn_status: components["schemas"]["SessionTurnStatus"];
            active_turn_id?: string;
            /** Format: int64 */
            notes_version: number;
            /** Format: int64 */
            created_at_ms: number;
            /** Format: int64 */
            updated_at_ms: number;
        };
        AttachmentView: {
            /** @enum {string} */
            kind: "file" | "deliverable" | "link";
            name: string;
            path?: string;
            deliverable_id?: string;
            url?: string;
            mime_type?: string;
            /** Format: int64 */
            size_bytes?: number;
        };
        ChatMessageView: {
            id: string;
            session_id: string;
            /** @enum {string} */
            direction: "in" | "out";
            peer: string;
            peer_name?: string;
            text: string;
            attachments?: components["schemas"]["AttachmentView"][];
            /** Format: int64 */
            created_at_ms: number;
        };
        QuestionOptionSpec: {
            label: string;
            value?: string;
            description?: string;
            recommended?: boolean;
        };
        QuestionSpec: {
            id: string;
            question: string;
            /** @enum {string} */
            input_type?: "single_select" | "multi_select" | "text" | "date" | "datetime";
            options?: components["schemas"]["QuestionOptionSpec"][];
            placeholder?: string;
            required?: boolean;
        };
        ActionPreview: {
            /** @enum {string} */
            kind?: "mcp_call" | "app_connect" | "app_grant" | "channel_connect" | "channel_pair" | "feishu_connect" | "feishu_pair" | "schedule_create" | "schedule_update" | "schedule_delete" | "skill_save" | "skill_delete" | "web_search" | "device_call" | "questions" | "takeover";
            channel_id?: string;
            server_name?: string;
            tool_name?: string;
            description?: string;
            app_id?: string;
            slug?: string;
            title?: string;
            auth_type?: string;
            endpoint_url?: string;
            token_hint?: string;
            token_create_url?: string;
            endpoint_ready?: boolean;
            auth_ready?: boolean;
            supports_device_flow?: boolean;
            needs_user_client?: boolean;
            bot_id?: string;
            code?: string;
            instruction?: string;
            expires_in_min?: number;
            device_runner_id?: string;
            can_remember?: boolean;
            device_revision?: string;
            device_name?: string;
            questions?: components["schemas"]["QuestionSpec"][];
            target_url?: string;
        };
        PendingActionView: {
            action_id: string;
            /** @enum {string} */
            kind: "approval" | "question" | "takeover";
            session_id: string;
            turn_id?: string;
            tool_call_id: string;
            tool_name: string;
            arguments?: components["schemas"]["JSONObject"];
            reason?: string;
            tainted?: boolean;
            preview?: components["schemas"]["ActionPreview"];
            /** Format: int64 */
            created_at_ms: number;
        };
        PendingActionItem: components["schemas"]["PendingActionView"] & {
            bot_id: string;
            bot_name: string;
            bot_avatar?: string;
        };
        ActionRespondResult: {
            ok: boolean;
            action_id: string;
            /** @enum {string} */
            status: "approved" | "denied" | "answered";
        };
        QueuedInboxView: {
            inbox_id: string;
            prompt: string;
            /** Format: int64 */
            created_at_ms: number;
        };
        ReminderView: {
            inbox_id: string;
            note: string;
            /** Format: int64 */
            deliver_at_ms: number;
            promise_to?: string;
            /** Format: int64 */
            created_at_ms: number;
        };
        BackgroundTaskView: {
            cancel_requested?: boolean;
            handle: string;
            session_id: string;
            /** @enum {string} */
            kind: "runner_tool" | "remote_task" | "vcoder";
            title: string;
            remote_id?: string;
            /** @enum {string} */
            status: "running" | "done" | "failed" | "unknown" | "cancelled";
            result?: string;
            /** Format: int64 */
            started_at_ms: number;
            /** Format: int64 */
            ended_at_ms?: number;
        };
        InflightActivity: {
            turn_id: string;
            step?: string;
            phase: components["schemas"]["ActivityPhase"];
        };
        StreamingMessage: {
            message_id: string;
            text: string;
        };
        Inflight: {
            turn_id: string;
            activity?: components["schemas"]["InflightActivity"];
            streaming_message?: components["schemas"]["StreamingMessage"];
        };
        SessionHistoryResult: {
            session: components["schemas"]["SessionView"];
            messages: components["schemas"]["ChatMessageView"][];
            /** Format: int64 */
            last_seq: number;
            pending_actions: components["schemas"]["PendingActionView"][];
            queue: components["schemas"]["QueuedInboxView"][];
            reminders: components["schemas"]["ReminderView"][];
            notes: string;
            /** Format: int64 */
            notes_version: number;
            tasks: components["schemas"]["BackgroundTaskView"][];
            inflight?: components["schemas"]["Inflight"];
        };
        ContentBlockView: {
            /** @enum {string} */
            type: "text" | "tool_use" | "tool_result";
            text?: string;
            tool_call_id?: string;
            tool_name?: string;
            input?: unknown;
            content?: string;
            is_error?: boolean;
        };
        StreamEntryView: {
            /** Format: int64 */
            seq: number;
            turn_id?: string;
            /** @enum {string} */
            role: "user" | "assistant" | "system";
            /** @enum {string} */
            kind: "inbox" | "assistant" | "tool_result" | "system";
            blocks: components["schemas"]["ContentBlockView"][];
            thinking?: string;
            /** Format: int64 */
            created_at_ms: number;
        };
        SessionStreamResult: {
            entries: components["schemas"]["StreamEntryView"][];
            tasks: components["schemas"]["BackgroundTaskView"][];
            /** Format: int64 */
            window_start_seq: number;
        };
        /** @enum {string} */
        SessionEventKind: "message_delta" | "message" | "activity" | "turn_started" | "turn_completed" | "turn_cancelled" | "turn_failed" | "approval_requested" | "approval_resolved" | "question_requested" | "question_answered" | "takeover_requested" | "takeover_resolved" | "desktop_taken" | "desktop_released" | "inbox_updated" | "messages_cancelled" | "reminder_set" | "notes_updated" | "task_started" | "task_finished" | "deliverable_added" | "machine_woken" | "memory_changed" | "thinking_delta" | "thought" | "tool_started" | "tool_stream" | "tool_finished" | "model_retry";
        SessionEvent: {
            session_id: string;
            turn_id?: string;
            /** Format: int64 */
            seq: number;
            /** Format: int64 */
            timestamp_ms: number;
            kind: components["schemas"]["SessionEventKind"];
            payload?: components["schemas"]["JSONObject"];
        };
        TurnSubmitRequest: {
            prompt: string;
            attachments?: components["schemas"]["AttachmentView"][];
            client_message_id?: string;
        };
        TurnSubmitResponse: {
            inbox_id: string;
            message_id: string;
            queued: boolean;
        };
        ApprovalRespondRequest: {
            /** @enum {string} */
            decision: "allow_once" | "allow_with_patch" | "allow_always" | "deny";
            modified_arguments?: components["schemas"]["JSONObject"];
            feedback?: string;
            /** @enum {string} */
            remember_scope?: "bot_authorization" | "device_rule";
        };
        QuestionRespondRequest: {
            answers: {
                [key: string]: string;
            };
            feedback?: string;
        };
        Bot: {
            bot_id: string;
            user_id: string;
            session_id: string;
            name: string;
            avatar: string;
            role: string;
            first_skill?: string;
            instructions: string;
            runner_id: string;
            tools_allowlist: string[];
            require_rules: string[];
            allow_rules: string[];
            is_primary: boolean;
            /** Format: int64 */
            last_finished_seq: number;
            /** Format: int64 */
            last_quiet_seq: number;
            /** Format: int64 */
            created_at_ms: number;
            /** Format: int64 */
            updated_at_ms: number;
            turn_status?: components["schemas"]["SessionTurnStatus"];
            active_turn_id?: string;
            preview?: string;
            has_pending?: boolean;
            has_unread?: boolean;
        };
        CreateBotInput: {
            template_id?: string;
            name?: string;
            avatar?: string;
            role?: string;
            first_skill?: string;
            instructions?: string;
            runner_id?: string;
            tools_allowlist?: string[];
            require_rules?: string[];
            allow_rules?: string[];
            is_primary?: boolean;
        };
        UpdateBotInput: {
            name?: string;
            avatar?: string;
            instructions?: string;
            runner_id?: string;
            tools_allowlist?: string[];
            require_rules?: string[];
            allow_rules?: string[];
            is_primary?: boolean;
        };
        BotTemplate: {
            template_id: string;
            name: string;
            avatar: string;
            role: string;
            tagline: string;
            instructions: string;
            tools_allowlist: string[];
            require_rules: string[];
            allow_rules: string[];
            default_primary: boolean;
            getting_started?: string;
            suggested_schedule?: string;
        };
        BotAuthorizationItem: {
            action_kind: string;
            scope: string;
        };
        AvailableAuthorizationScope: {
            action_kind: string;
            scope: string;
            label: string;
        };
        BotGrantView: {
            connection: components["schemas"]["AppConnection"];
            enabled: boolean;
            tool_perms?: {
                [key: string]: "allow" | "ask" | "deny";
            };
        };
        SaveBotGrantInput: {
            connection_id: string;
            enabled: boolean;
            tool_perms?: {
                [key: string]: "allow" | "ask" | "deny";
            };
        };
        BotDailyUsage: {
            day_key: string;
            /** Format: int64 */
            input_tokens: number;
            /** Format: int64 */
            output_tokens: number;
            /** Format: int64 */
            total_tokens: number;
            /** Format: int64 */
            turns_count: number;
        };
        BotUsageSummary: {
            bot_id: string;
            day_key: string;
            /** Format: int64 */
            today_input_tokens: number;
            /** Format: int64 */
            today_output_tokens: number;
            /** Format: int64 */
            today_total_tokens: number;
            /** Format: int64 */
            today_turns: number;
            /** Format: int64 */
            total_tokens_7d: number;
            /** Format: int64 */
            daily_token_limit: number;
            budget_exceeded: boolean;
            recent_days: components["schemas"]["BotDailyUsage"][];
        };
        Schedule: {
            schedule_id: string;
            bot_id: string;
            user_id: string;
            name: string;
            cron_expr?: string;
            interval_minutes?: number;
            /** Format: int64 */
            once_at_ms?: number;
            prompt: string;
            enabled: boolean;
            /** Format: int64 */
            next_run_ms: number;
            /** Format: int64 */
            last_run_ms: number;
            last_status: string;
            /** Format: int64 */
            created_at_ms: number;
        };
        SaveScheduleInput: {
            schedule_id?: string;
            name?: string;
            cron_expr?: string;
            interval_minutes?: number;
            /** Format: int64 */
            once_at_ms?: number;
            prompt: string;
            enabled?: boolean;
        };
        Deliverable: {
            deliverable_id: string;
            bot_id: string;
            session_id: string;
            /** @enum {string} */
            kind: "file" | "pr" | "link";
            name: string;
            target_ref: string;
            note: string;
            /** Format: int64 */
            updated_at_ms: number;
        };
        DeliverableContentJSON: {
            deliverable_id: string;
            name: string;
            content_type: string;
            size: number;
            inline_safe: boolean;
            content_base64: string;
            text?: string;
        };
        BotSharedChatMsg: {
            id?: string;
            role: string;
            content: string;
        };
        BotSharedChatSession: {
            id?: string;
            title: string;
            /** Format: int64 */
            created_at_ms?: number;
            messages: components["schemas"]["BotSharedChatMsg"][];
        };
        BotSpecSkill: {
            name: string;
            description: string;
            body: string;
        };
        BotSpecRoutine: {
            name: string;
            cron_expr?: string;
            interval_minutes?: number;
            prompt: string;
        };
        BotSpecPackage: {
            format: string;
            name: string;
            avatar?: string;
            role?: string;
            default_primary?: boolean;
            description: string;
            instructions: string;
            getting_started?: string;
            tools_allowlist?: string[];
            require_rules?: string[];
            allow_rules?: string[];
            skills: components["schemas"]["BotSpecSkill"][];
            routines: components["schemas"]["BotSpecRoutine"][];
            plugins: unknown[];
            memories: string[];
            vcoder_chats?: components["schemas"]["BotSharedChatSession"][];
        };
        ExportDraft: {
            draft_id: string;
            bot_id: string;
            share_code?: string;
            package: components["schemas"]["BotSpecPackage"];
            /** Format: int64 */
            created_at_ms: number;
        };
        BotShareStatus: {
            code: string;
            published: boolean;
            chat_sessions: number;
            chat_messages: number;
        };
        BotSharePublishResponse: {
            code: string;
            published: boolean;
            package: components["schemas"]["BotSpecPackage"];
            chat_sessions: number;
            chat_messages: number;
        };
        BotSharePreviewResponse: {
            code: string;
            package: components["schemas"]["BotSpecPackage"];
            chat_sessions: number;
            chat_messages: number;
        };
        MarketTemplate: {
            template_id: string;
            name: string;
            avatar: string;
            role: string;
            tagline: string;
            source: string;
            enabled: boolean;
            created_by?: string;
            /** Format: int64 */
            updated_at_ms: number;
            package: components["schemas"]["BotSpecPackage"];
        };
        MemoryContentRequest: {
            content: string;
        };
        BotMemory: {
            memory_id: string;
            bot_id?: string;
            /** @enum {string} */
            scope?: "bot" | "group" | "team";
            group_id?: string;
            content: string;
            /** @enum {string} */
            tier?: "hot" | "cold";
            actor?: string;
            /** Format: int64 */
            created_at_ms: number;
            /** Format: int64 */
            updated_at_ms?: number;
        };
        MemoryQuota: {
            max_items: number;
            max_bytes: number;
        };
        MemoryJournal: {
            journal_id: string;
            /** @enum {string} */
            scope: "bot" | "group" | "team";
            bot_id?: string;
            group_id?: string;
            memory_id: string;
            /** @enum {string} */
            op: "add" | "replace" | "remove" | "undo";
            actor: string;
            before?: components["schemas"]["BotMemory"];
            after?: components["schemas"]["BotMemory"];
            undone: boolean;
            undone_of?: string;
            /** Format: int64 */
            created_at_ms: number;
        };
        ScopedMemoryListResponse: {
            items: components["schemas"]["BotMemory"][];
            memories: components["schemas"]["BotMemory"][];
            hidden: number;
            archived_count: number;
            quota: components["schemas"]["MemoryQuota"];
            cold?: components["schemas"]["BotMemory"][];
            archived?: components["schemas"]["BotMemory"][];
        };
        SaveMemoryResponse: {
            memory: components["schemas"]["BotMemory"];
            memory_id: string;
            content: string;
            demoted: number;
            duplicate: boolean;
        };
        ReplaceMemoryResponse: {
            memory: components["schemas"]["BotMemory"];
            demoted: number;
        };
        ProvisionSandboxRequest: {
            repo_url?: string;
            git_branch?: string;
            force_new?: boolean;
            persistent?: boolean;
        };
        SandboxInstance: {
            sandbox_id: string;
            owner_user_id: string;
            driver: string;
            /** @enum {string} */
            status: "provisioning" | "ready" | "stopped" | "terminated";
            persistent: boolean;
            repo_url?: string;
            git_branch?: string;
            workspace_dir: string;
            /** Format: int64 */
            created_at_ms: number;
            /** Format: int64 */
            last_active_ms: number;
            /** Format: int64 */
            expires_at_ms: number;
        };
        RunnerSummary: {
            runner_id: string;
            /** @enum {string} */
            mode: "desktop_local" | "cloud_vm";
            hostname: string;
            os: string;
            arch: string;
            workspace_root: string;
            capabilities: string[];
            protocol_version: string;
            runner_version?: string;
            sandboxed: boolean;
            /** Format: int64 */
            last_seen_ms: number;
        };
        MachineStatusResponse: {
            machine_id: string;
            pool_enabled: boolean;
            machine: components["schemas"]["SandboxInstance"] | null;
            local_runners: components["schemas"]["RunnerSummary"][];
        };
        WorkspaceSnapshotResult: {
            workspace_root: string;
            vcoder_md?: string;
            git_branch?: string;
            git_status_short?: string;
            skills: {
                name: string;
                description: string;
                relative_path: string;
            }[];
            top_files: string[];
        };
        UploadFileBase64Request: {
            file_name: string;
            content_base64: string;
        };
        UploadFileResponse: {
            path: string;
            size: number;
        };
        TakeoverLeaseView: {
            bot_id: string;
            conn_id: string;
            target_url?: string;
            active: boolean;
            /** Format: int64 */
            taken_at_ms: number;
            /** Format: int64 */
            last_touch_ms: number;
            /** Format: int64 */
            lease_until_ms: number;
        };
        /** @enum {string} */
        DeviceGrant: "never" | "ask" | "edit" | "all";
        DeviceView: {
            runner_id: string;
            name: string;
            hostname: string;
            os: string;
            arch: string;
            online: boolean;
            grant: components["schemas"]["DeviceGrant"];
            allow_rules: string[];
            /** Format: int64 */
            last_seen_ms: number;
        };
        AppConnection: {
            connection_id: string;
            user_id: string;
            name: string;
            slug: string;
            /** @enum {string} */
            kind: "mcp_http" | "http_api" | "coder";
            endpoint_url: string;
            auth_header: string;
            auth_prefix: string;
            headers?: {
                [key: string]: string;
            };
            has_secret: boolean;
            secret_mask?: string;
            status: string;
            /** Format: int64 */
            created_at_ms: number;
            /** Format: int64 */
            updated_at_ms: number;
        };
        SaveConnectionInput: {
            connection_id?: string;
            name?: string;
            slug?: string;
            /** @enum {string} */
            kind?: "mcp_http" | "http_api" | "coder";
            endpoint_url?: string;
            auth_header?: string;
            auth_prefix?: string;
            secret?: string;
            headers?: {
                [key: string]: string;
            };
        };
        ProbeResult: {
            ok: boolean;
            tools: number;
            writes: number;
            message?: string;
        };
        RemoteMcpTool: {
            name: string;
            exposed_name: string;
            description: string;
            inputSchema?: components["schemas"]["JSONObject"];
            read_only: boolean;
            destructive?: boolean;
            effective_mode: string;
        };
        DeviceFlowConfig: {
            device_code_url: string;
            token_url: string;
            scope?: string;
        };
        CatalogApp: {
            app_id: string;
            slug: string;
            title: string;
            icon?: string;
            description: string;
            /** @enum {string} */
            kind: "mcp_http" | "http_api" | "coder";
            /** @enum {string} */
            auth_type: "token" | "oauth" | "none";
            /** @enum {string} */
            scope?: "user" | "platform";
            endpoint_url: string;
            service_url?: string;
            probe_path?: string;
            provides?: string[];
            always_confirm?: string[];
            device_flow?: components["schemas"]["DeviceFlowConfig"];
            token_header: string;
            token_prefix: string;
            headers?: {
                [key: string]: string;
            };
            token_hint: string;
            token_create_url?: string;
            oauth_authorize_url?: string;
            oauth_token_url?: string;
            oauth_authorize_path?: string;
            oauth_token_path?: string;
            oauth_token_body?: string;
            oauth_scopes?: string;
            oauth_client_id?: string;
            has_client_secret?: boolean;
            has_platform_secret?: boolean;
            platform_secret_mask?: string;
            needs_user_client?: boolean;
            supports_device_flow?: boolean;
            endpoint_ready?: boolean;
            auth_ready?: boolean;
            source?: string;
            enabled: boolean;
            connection_count?: number;
            /** Format: int64 */
            updated_at_ms: number;
            connected?: components["schemas"]["AppConnection"];
        };
        SaveCatalogAppInput: {
            app_id?: string;
            slug: string;
            title: string;
            icon?: string;
            description?: string;
            /** @enum {string} */
            kind: "mcp_http" | "http_api" | "coder";
            /** @enum {string} */
            auth_type: "token" | "oauth" | "none";
            /** @enum {string} */
            scope?: "user" | "platform";
            endpoint_url: string;
            service_url?: string;
            probe_path?: string;
            provides?: string[];
            always_confirm?: string[];
            device_flow?: components["schemas"]["DeviceFlowConfig"];
            token_header?: string;
            token_prefix?: string;
            headers?: {
                [key: string]: string;
            };
            token_hint?: string;
            token_create_url?: string;
            oauth_authorize_url?: string;
            oauth_token_url?: string;
            oauth_authorize_path?: string;
            oauth_token_path?: string;
            oauth_token_body?: string;
            oauth_scopes?: string;
            oauth_client_id?: string;
            oauth_client_secret?: string;
            platform_secret?: string;
            enabled?: boolean;
        };
        DeviceFlowStatus: {
            state: string;
            app_slug?: string;
            user_code?: string;
            verification_uri?: string;
            /** Format: int64 */
            expires_at_ms?: number;
            connection_id?: string;
            error?: string;
        };
        Skill: {
            skill_id: string;
            /** @enum {string} */
            scope: "public" | "user";
            user_id: string;
            name: string;
            description: string;
            body?: string;
            sha256: string;
            can_undo: boolean;
            enabled: boolean;
            source: string;
            used_by_bot?: boolean;
            used_by_count?: number;
            /** Format: int64 */
            created_at_ms: number;
            /** Format: int64 */
            updated_at_ms: number;
        };
        SaveSkillInput: {
            skill_id?: string;
            name?: string;
            description?: string;
            body?: string;
            text?: string;
            enabled?: boolean;
            source?: string;
        };
        ChannelAdapter: {
            channel_id: string;
            title: string;
            description?: string;
            endpoint_url: string;
            has_secret: boolean;
            secret_mask?: string;
            capabilities?: string[];
            enabled: boolean;
            /** Format: int64 */
            updated_at_ms: number;
        };
        SaveChannelAdapterInput: {
            channel_id: string;
            title?: string;
            description?: string;
            endpoint_url: string;
            auth_secret?: string;
            capabilities?: string[];
            enabled?: boolean;
        };
        ChannelStatusView: {
            channel_id: string;
            adapter_ready: boolean;
            title?: string;
            description?: string;
            capabilities?: string[];
            configured: boolean;
            install_id?: string;
            external_user_id: string;
            bound_open_id?: string;
            away: boolean;
            push_enabled: boolean;
            push_delay_sec: number;
            /** Format: int64 */
            updated_at_ms: number;
            meta?: components["schemas"]["JSONObject"];
            user_id?: string;
            app_id?: string;
            has_secret?: boolean;
            secret_mask?: string;
            verification_token?: string;
            api_base_url?: string;
        } & {
            [key: string]: unknown;
        };
        ChannelConfigInput: {
            app_id?: string;
            app_secret?: string;
            verification_token?: string;
            api_base_url?: string;
        } & {
            [key: string]: unknown;
        };
        ChannelOnboardingStatus: {
            flow_id?: string;
            status: string;
            qr_url?: string;
            expires_in?: number;
            /** Format: int64 */
            expires_at_ms?: number;
            install_id?: string;
            app_id?: string;
            external_user_id?: string;
            bound_open_id?: string;
            error?: string;
        } & {
            [key: string]: unknown;
        };
        ChannelInboundMessageRequest: {
            install_id: string;
            external_event_id: string;
            external_user_id: string;
            text: string;
            metadata?: components["schemas"]["JSONObject"];
        };
        ChannelInboundApprovalRequest: {
            install_id?: string;
            external_event_id?: string;
            external_user_id: string;
            action_id: string;
            session_id?: string;
            /** @enum {string} */
            decision: "allow_once" | "allow" | "deny";
            feedback?: string;
        };
        ChannelInboundQuestionRequest: {
            install_id?: string;
            external_event_id?: string;
            external_user_id: string;
            action_id: string;
            session_id?: string;
            answers: {
                [key: string]: string;
            };
            feedback?: string;
        };
        ChannelInboundRedeemBindCodeRequest: {
            install_id?: string;
            external_user_id: string;
            code: string;
        };
        ChannelInboundOnboardingConnectedRequest: {
            user_id: string;
            install_id?: string;
            external_user_id?: string;
            configured: boolean;
            meta?: components["schemas"]["JSONObject"];
        };
        FeishuConfig: components["schemas"]["ChannelStatusView"];
        SaveFeishuConfigInput: {
            app_id: string;
            app_secret?: string;
            verification_token?: string;
            api_base_url?: string;
        };
        FeishuQRScanStatus: components["schemas"]["ChannelOnboardingStatus"];
        RemoteTaskEngine: {
            engine_id: string;
            slug: string;
            title: string;
            base_url: string;
            service_token_header: string;
            has_service_token: boolean;
            service_token_mask?: string;
            workspaces_path: string;
            webhook_url?: string;
            has_webhook_secret: boolean;
            webhook_secret_mask?: string;
            webhook_sig_header: string;
            workspace_capability: string;
            code_host_capability: string;
            enabled: boolean;
            is_default: boolean;
            /** Format: int64 */
            updated_at_ms: number;
        };
        SaveRemoteTaskEngineInput: {
            engine_id?: string;
            slug: string;
            title?: string;
            base_url: string;
            service_token_header?: string;
            service_token?: string;
            workspaces_path?: string;
            webhook_url?: string;
            webhook_secret?: string;
            webhook_sig_header?: string;
            workspace_capability?: string;
            code_host_capability?: string;
            enabled?: boolean;
            is_default?: boolean;
        };
        CoderWorkspaceSummary: {
            id: string;
            name: string;
            owner_name: string;
            template_name?: string;
            template_display_name?: string;
            status: string;
            agent_status?: string;
            runner_id: string;
            runner_online: boolean;
            web_ide_url?: string;
            coder_web_ide_url: string;
            vscode_remote_uri: string;
            last_used_at?: string;
        };
        WakeWorkspaceResponse: {
            workspace: components["schemas"]["CoderWorkspaceSummary"];
            woke_from_sleep: boolean;
            pairing_command?: string;
        };
        CloudTask: {
            task_id: string;
            user_id: string;
            session_id: string;
            workspace_id?: string;
            workspace_owner: string;
            workspace_name: string;
            runner_id: string;
            repo_path: string;
            base_branch: string;
            worktree_slug: string;
            worktree_path: string;
            branch_name: string;
            title: string;
            prompt: string;
            status: string;
            web_ide_url?: string;
            coder_web_ide_url?: string;
            vscode_remote_uri?: string;
            pr_url?: string;
            summary?: string;
            last_error?: string;
            error_text?: string;
            /** Format: int64 */
            created_at_ms: number;
            /** Format: int64 */
            updated_at_ms: number;
            /** Format: int64 */
            completed_at_ms?: number;
        };
        VCoderPendingGate: {
            gate_id: string;
            task_id?: string;
            gate_kind: string;
            tool_name: string;
            reason?: string;
            tainted?: boolean;
            arguments?: components["schemas"]["JSONObject"];
            outbound_preview?: components["schemas"]["JSONObject"];
            status?: string;
            /** Format: int64 */
            created_at_ms: number;
        };
        VCoderTaskDetail: {
            task: components["schemas"]["CloudTask"];
            pending_gate?: components["schemas"]["VCoderPendingGate"];
        };
        DispatchVCoderTaskRequest: {
            engine?: string;
            bot_id?: string;
            workspace_id?: string;
            workspace_owner?: string;
            workspace_name: string;
            repo_path?: string;
            base_branch?: string;
            title?: string;
            prompt: string;
            model?: string;
            forge_repo?: string;
        };
        HubSettings: {
            /** @description GitHub 仓库 owner/name，空表示未启用 */
            repo: string;
            /** @description 分支或版本号 */
            ref: string;
            /** @description 自动拉取间隔（秒），0 表示只能手动同步 */
            poll_interval_sec: number;
            token_configured: boolean;
        };
        SaveHubSettingsRequest: {
            /** @description owner/name，空表示停用 */
            repo?: string;
            /** @description 空表示 main */
            ref?: string;
            /** @description 0 或 60..86400 */
            poll_interval_sec?: number;
            /** @description GitHub 只读令牌（只写不读）；非空表示更换，空表示不变 */
            token?: string;
            clear_token?: boolean;
        };
        HubSyncStatus: {
            configured: boolean;
            /** @description 最近一次同步使用的仓库 */
            repo?: string;
            ref?: string;
            /** @description 最近一次同步下载到的提交编号 */
            commit?: string;
            /** Format: int64 */
            last_synced_at_ms?: number;
            templates_updated: number;
            skills_updated: number;
            apps_updated: number;
            templates_removed?: number;
            skills_removed?: number;
            apps_removed?: number;
            digest?: string;
            last_error?: string;
            /** @description 线上当前内容来自的仓库（最近一次成功同步） */
            synced_repo?: string;
            synced_ref?: string;
            synced_commit?: string;
            /** Format: int64 */
            synced_at_ms?: number;
            /**
             * Format: int64
             * @description 当前 controld 最近一次下载检查的时间
             */
            last_check_at_ms?: number;
            /** @description 当前 controld 最近一次下载失败的原因 */
            last_check_error?: string;
            /** @description GitHub 返回的令牌过期时间 */
            token_expires_at?: string;
        };
        LocalAccount: {
            /** @description 不可变内部标识（UUIDv7），用于所有 user_id 路径参数与鉴权主体 */
            user_id: string;
            username: string;
            is_admin: boolean;
            disabled: boolean;
            /** Format: int64 */
            created_at_ms: number;
            /** Format: int64 */
            updated_at_ms: number;
        };
        AdminUserSummary: {
            user_id: string;
            display_name?: string;
            username?: string;
            email?: string;
            /**
             * @description 由凭据表动态计算（user_passwords / user_identities），无本地密码与 SSO 绑定时为空
             * @enum {string}
             */
            auth_source?: "local" | "sso" | "hybrid";
            bot_count: number;
            session_count: number;
            disabled: boolean;
            is_admin: boolean;
            has_byok: boolean;
            has_local_password?: boolean;
            default_model?: string;
            /** Format: int64 */
            last_login_at_ms?: number;
            /** Format: int64 */
            updated_at_ms: number;
            machine_id: string;
            machine_status: string;
        };
        AdminOverviewResponse: {
            self_user_id: string;
            users: components["schemas"]["AdminUserSummary"][];
            catalog_apps: components["schemas"]["CatalogApp"][];
            public_skills: components["schemas"]["Skill"][];
            market: components["schemas"]["MarketTemplate"][];
            hub_status: components["schemas"]["HubSyncStatus"];
        };
        AdminCreateUserRequest: {
            username: string;
            password: string;
            is_admin?: boolean;
        };
        AdminSaveMarketTemplateRequest: {
            template_id?: string;
            tagline?: string;
            enabled?: boolean;
            raw_json?: string;
            package?: components["schemas"]["BotSpecPackage"];
        };
        AdminImportMarketBatchRequest: {
            files: {
                file: string;
                template_id?: string;
                raw_json: string;
            }[];
        };
        AdminImportMarketBatchResponse: {
            imported: number;
            results: {
                file: string;
                ok: boolean;
                template_id?: string;
                name?: string;
                error?: string;
            }[];
        };
        AdminQuotasInfo: {
            max_tpm_global: number;
            max_tpm_per_user: number;
            max_turns_per_user: number;
            allow_private_mcp: boolean;
            updated_by: string;
            /** Format: int64 */
            updated_at_ms: number;
        };
        AdminRuntimeInfo: {
            /** Format: int64 */
            started_at_ms: number;
            /** Format: int64 */
            uptime_sec: number;
            db_driver: string;
            redis_enabled: boolean;
            sandbox_driver: string;
            /** Format: int64 */
            sandbox_idle_ttl_sec: number;
            max_sandboxes_per_user: number;
            provider_kind: string;
            llm_base_url: string;
            default_model: string;
            compact_model: string;
            memory_model: string;
            catalog_models: string[];
            oidc_enabled: boolean;
            oidc_provider_name: string;
            dev_sso: boolean;
            websearch_enabled: boolean;
            allow_private_mcp: boolean;
            web_hosted: boolean;
            hub_status?: components["schemas"]["HubSyncStatus"];
        };
        AdminMetricsInfo: {
            /** Format: int64 */
            total_users: number;
            /** Format: int64 */
            disabled_users: number;
            /** Format: int64 */
            admin_users: number;
            /** Format: int64 */
            total_bots: number;
            /** Format: int64 */
            total_sessions: number;
            /** Format: int64 */
            active_sessions: number;
            /** Format: int64 */
            online_runners: number;
            /** Format: int64 */
            online_cloud_vms: number;
            /** Format: int64 */
            online_desktops: number;
            /** Format: int64 */
            pending_actions: number;
            /** Format: int64 */
            running_tasks: number;
            /** Format: int64 */
            enabled_schedules: number;
            /** Format: int64 */
            today_tokens: number;
            /** Format: int64 */
            tokens_7d: number;
            /** Format: int64 */
            today_turns: number;
        };
        AdminTopUserItem: {
            user_id: string;
            /** Format: int64 */
            today_tokens: number;
            /** Format: int64 */
            tokens_7d: number;
            /** Format: int64 */
            turns_7d: number;
            /** Format: int64 */
            bot_count: number;
        };
        AdminSystemStatusResponse: {
            runtime: components["schemas"]["AdminRuntimeInfo"];
            quotas: components["schemas"]["AdminQuotasInfo"];
            metrics: components["schemas"]["AdminMetricsInfo"];
            top_users: components["schemas"]["AdminTopUserItem"][];
        };
        AdminMachineItem: {
            sandbox_id: string;
            owner_user_id: string;
            driver: string;
            status: string;
            persistent: boolean;
            workspace_dir: string;
            /** Format: int64 */
            created_at_ms: number;
            /** Format: int64 */
            last_active_ms: number;
            /** Format: int64 */
            expires_at_ms: number;
            online: boolean;
        };
        AdminRunnerItem: {
            runner_id: string;
            owner_user_id: string;
            mode: string;
            hostname?: string;
            os?: string;
            arch?: string;
            workspace_root?: string;
            sandboxed: boolean;
            runner_version?: string;
            /** Format: int64 */
            last_seen_ms: number;
        };
        AdminMachinesResponse: {
            driver: string;
            machines: components["schemas"]["AdminMachineItem"][];
            runners: components["schemas"]["AdminRunnerItem"][];
        };
        AdminSettingsResponse: {
            quotas: components["schemas"]["AdminQuotasInfo"];
            runtime: components["schemas"]["AdminRuntimeInfo"];
        };
        AdminSettingsSaveRequest: {
            max_tpm_global: number;
            max_tpm_per_user: number;
            max_turns_per_user: number;
            allow_private_mcp: boolean;
        };
        AdminOperationSchedule: {
            schedule_id: string;
            bot_id: string;
            bot_name: string;
            user_id: string;
            name: string;
            cron_expr?: string;
            interval_minutes?: number;
            /** Format: int64 */
            once_at_ms?: number;
            enabled: boolean;
            /** Format: int64 */
            next_run_ms: number;
            /** Format: int64 */
            last_run_ms: number;
            last_status: string;
        };
        AdminOperationTask: {
            handle: string;
            session_id: string;
            bot_name: string;
            user_id: string;
            kind: string;
            title: string;
            status: string;
            /** Format: int64 */
            started_at_ms: number;
            /** Format: int64 */
            ended_at_ms: number;
        };
        AdminOperationPendingAction: {
            action_id: string;
            session_id: string;
            bot_name: string;
            user_id: string;
            kind: string;
            tool_name: string;
            reason: string;
            /** Format: int64 */
            created_at_ms: number;
        };
        AdminOperationsResponse: {
            schedules: components["schemas"]["AdminOperationSchedule"][];
            tasks: components["schemas"]["AdminOperationTask"][];
            pending_actions: components["schemas"]["AdminOperationPendingAction"][];
        };
        AdminAuditLogItem: {
            id: string;
            actor_user_id: string;
            action: string;
            target_type: string;
            target_id: string;
            detail: {
                [key: string]: unknown;
            };
            /** Format: int64 */
            created_at_ms: number;
        };
        AdminAuditLogsResponse: {
            logs: components["schemas"]["AdminAuditLogItem"][];
        };
    };
    responses: {
        /** @description 统一错误响应体（4xx / 5xx） */
        Error: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/json": components["schemas"]["ErrorBody"];
            };
        };
    };
    parameters: {
        /** @description 常驻会话 ID */
        SessionID: string;
        /** @description 员工 ID */
        BotID: string;
        /** @description 待办动作 ID */
        ActionID: string;
        /** @description Runner / 设备 ID */
        RunnerID: string;
    };
    requestBodies: never;
    headers: never;
    pathItems: never;
}
export type $defs = Record<string, never>;
export interface operations {
    getHealthz: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 服务健康 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @constant */
                        status: "ok";
                    };
                };
            };
            default: components["responses"]["Error"];
        };
    };
    getAuthConfig: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 认证配置 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AuthConfigResponse"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    startAuthLogin: {
        parameters: {
            query?: {
                /** @description 登录完成后回跳的前端来源（默认 `/`） */
                origin?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 重定向至身份提供商登录页 */
            302: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            default: components["responses"]["Error"];
        };
    };
    startOidcLogin: {
        parameters: {
            query?: {
                origin?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 重定向至 OIDC 登录页 */
            302: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            default: components["responses"]["Error"];
        };
    };
    localLogin: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["LocalLoginRequest"];
            };
        };
        responses: {
            /** @description 登录成功，返回访问令牌与刷新令牌 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["LocalLoginResponse"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    refreshAuthToken: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["AuthRefreshRequest"];
            };
        };
        responses: {
            /** @description 刷新成功，返回新令牌对 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AuthRefreshResponse"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    logoutAuth: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": {
                    refresh_token?: string;
                };
            };
        };
        responses: {
            /** @description 登出成功 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["OkResponse"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    logoutAllSessions: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 已吊销全部会话 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RevokeSessionsResponse"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    authCallback: {
        parameters: {
            query?: {
                state?: string;
                code?: string;
                error?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 重定向回客户端并在 fragment 中携带令牌 */
            302: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            default: components["responses"]["Error"];
        };
    };
    oidcCallback: {
        parameters: {
            query?: {
                state?: string;
                code?: string;
                error?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 重定向回客户端并在 fragment 中携带令牌 */
            302: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            default: components["responses"]["Error"];
        };
    };
    exchangeAuthToken: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    id_token: string;
                };
            };
        };
        responses: {
            /** @description 换取成功 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["TokenExchangeResponse"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    mcpOAuthCallback: {
        parameters: {
            query?: {
                state?: string;
                code?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 授权完成 HTML 页面 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "text/html": string;
                };
            };
            /** @description 重定向回前端来源 */
            302: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            default: components["responses"]["Error"];
        };
    };
    getAuthMe: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 当前登录用户信息 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AuthMeResponse"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    changePassword: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    old: string;
                    new: string;
                };
            };
        };
        responses: {
            /** @description 修改成功 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["OkResponse"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    listUserFacts: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 用户事实列表 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        facts: components["schemas"]["UserFact"][];
                    };
                };
            };
            default: components["responses"]["Error"];
        };
    };
    setUserFacts: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    key: string;
                    value?: string;
                };
            };
        };
        responses: {
            /** @description 保存成功 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["OkResponse"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    getUserUsage: {
        parameters: {
            query?: {
                range?: "24h" | "7d" | "30d" | "custom";
                /** @description 自定义起始日期（YYYY-MM-DD） */
                from?: string;
                /** @description 自定义结束日期（YYYY-MM-DD） */
                to?: string;
                /** @description 时区偏移（分钟） */
                tz?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 用户用量汇总报表 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["UserUsageReport"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    getUserLLM: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 个人 LLM 配置与就绪状态 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["UserLLMView"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    saveUserLLM: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["SaveUserLLMInput"];
            };
        };
        responses: {
            /** @description 保存后的个人 LLM 配置与就绪状态 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["UserLLMView"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    probeUserLLMModels: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @enum {string} */
                    provider_kind?: "anthropic" | "openai";
                    base_url?: string;
                    api_key?: string;
                };
            };
        };
        responses: {
            /** @description 探测到的模型 ID 列表 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        models: string[];
                    };
                };
            };
            default: components["responses"]["Error"];
        };
    };
    listLLMModels: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 平台模型目录 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ModelCatalogResult"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    listPendingActions: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 待处理待办列表 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        items: components["schemas"]["PendingActionItem"][];
                    };
                };
            };
            default: components["responses"]["Error"];
        };
    };
    listSessions: {
        parameters: {
            query?: {
                limit?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 会话列表 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        sessions: components["schemas"]["SessionView"][];
                    };
                };
            };
            default: components["responses"]["Error"];
        };
    };
    getSession: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description 常驻会话 ID */
                id: components["parameters"]["SessionID"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 会话摘要 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SessionView"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    streamSessionEvents: {
        parameters: {
            query?: {
                /** @description 回放起点序号或 `latest` */
                after_seq?: string;
                /** @description 设为 `live` 时跳过历史回放，仅订阅实时事件 */
                mode?: "live";
            };
            header?: {
                /** @description 断线重连游标（优先级高于 after_seq） */
                "Last-Event-ID"?: string;
            };
            path: {
                /** @description 常驻会话 ID */
                id: components["parameters"]["SessionID"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description SSE 事件流（每条 `data:` 为 `SessionEvent` JSON） */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "text/event-stream": components["schemas"]["SessionEvent"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    getSessionHistory: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description 常驻会话 ID */
                id: components["parameters"]["SessionID"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 会话历史快照 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SessionHistoryResult"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    getSessionNotes: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description 常驻会话 ID */
                id: components["parameters"]["SessionID"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 工作笔记与版本号 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        notes: string;
                        /** Format: int64 */
                        notes_version: number;
                    };
                };
            };
            default: components["responses"]["Error"];
        };
    };
    getSessionStream: {
        parameters: {
            query?: {
                before_seq?: number;
                run_id?: string;
                limit?: number;
            };
            header?: never;
            path: {
                /** @description 常驻会话 ID */
                id: components["parameters"]["SessionID"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 展开消息流 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SessionStreamResult"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    exportSession: {
        parameters: {
            query?: {
                format?: "json" | "markdown";
            };
            header?: never;
            path: {
                /** @description 常驻会话 ID */
                id: components["parameters"]["SessionID"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Markdown 文件或 JSON 导出结果 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "text/markdown": string;
                    "application/json": {
                        filename: string;
                        markdown: string;
                    };
                };
            };
            default: components["responses"]["Error"];
        };
    };
    submitTurn: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description 常驻会话 ID */
                id: components["parameters"]["SessionID"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["TurnSubmitRequest"];
            };
        };
        responses: {
            /** @description 入队回执 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["TurnSubmitResponse"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    cancelTurn: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description 常驻会话 ID */
                id: components["parameters"]["SessionID"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 取消结果 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CancelledResponse"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    removeQueuedMessage: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description 常驻会话 ID */
                id: components["parameters"]["SessionID"];
                inboxID: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 移除结果 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        removed: boolean;
                    };
                };
            };
            default: components["responses"]["Error"];
        };
    };
    updateQueuedMessage: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description 常驻会话 ID */
                id: components["parameters"]["SessionID"];
                inboxID: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    prompt: string;
                };
            };
        };
        responses: {
            /** @description 修改结果 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        updated: boolean;
                    };
                };
            };
            default: components["responses"]["Error"];
        };
    };
    clearSessionQueue: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description 常驻会话 ID */
                id: components["parameters"]["SessionID"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 已清空的收件箱条目 ID 列表 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        removed_ids: string[];
                    };
                };
            };
            default: components["responses"]["Error"];
        };
    };
    listSessionTasks: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description 常驻会话 ID */
                id: components["parameters"]["SessionID"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 后台任务列表 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        tasks: components["schemas"]["BackgroundTaskView"][];
                    };
                };
            };
            default: components["responses"]["Error"];
        };
    };
    cancelSessionTask: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description 常驻会话 ID */
                id: components["parameters"]["SessionID"];
                handle: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 取消结果与最新任务状态 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        cancelled: boolean;
                        task: components["schemas"]["BackgroundTaskView"];
                    };
                };
            };
            default: components["responses"]["Error"];
        };
    };
    approveAction: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description 待办动作 ID */
                actionID: components["parameters"]["ActionID"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ApprovalRespondRequest"];
            };
        };
        responses: {
            /** @description 审批结果 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ActionRespondResult"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    answerQuestionAction: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description 待办动作 ID */
                actionID: components["parameters"]["ActionID"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["QuestionRespondRequest"];
            };
        };
        responses: {
            /** @description 回答结果 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ActionRespondResult"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    listBotTemplates: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 内置员工模板列表 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        templates: components["schemas"]["BotTemplate"][];
                    };
                };
            };
            default: components["responses"]["Error"];
        };
    };
    importBotSpec: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    raw_json: string;
                    runner_id?: string;
                    include_chats?: boolean;
                };
            };
        };
        responses: {
            /** @description 导入创建的员工 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Bot"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    listBots: {
        parameters: {
            query?: {
                auto_bootstrap?: boolean;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 员工列表 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        bots: components["schemas"]["Bot"][];
                    };
                };
            };
            default: components["responses"]["Error"];
        };
    };
    createBot: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["CreateBotInput"];
            };
        };
        responses: {
            /** @description 已创建的员工 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Bot"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    deleteBot: {
        parameters: {
            query?: {
                force?: boolean;
            };
            header?: never;
            path: {
                /** @description 员工 ID */
                botID: components["parameters"]["BotID"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 删除结果 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        deleted: boolean;
                        session_id: string;
                    };
                };
            };
            default: components["responses"]["Error"];
        };
    };
    updateBot: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description 员工 ID */
                botID: components["parameters"]["BotID"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["UpdateBotInput"];
            };
        };
        responses: {
            /** @description 更新后的员工 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Bot"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    startBotOnboarding: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description 员工 ID */
                botID: components["parameters"]["BotID"];
            };
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": {
                    skill?: string;
                };
            };
        };
        responses: {
            /** @description 入职引导启动结果 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        started: boolean;
                        turn_id: string;
                        bot: components["schemas"]["Bot"];
                    };
                };
            };
            default: components["responses"]["Error"];
        };
    };
    listBotChats: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description 员工 ID */
                botID: components["parameters"]["BotID"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 可导出对话会话列表 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        sessions: components["schemas"]["BotSharedChatSession"][];
                    };
                };
            };
            default: components["responses"]["Error"];
        };
    };
    exportBotSpec: {
        parameters: {
            query?: {
                include_memories?: boolean;
                include_chats?: boolean;
                /** @description 逗号分隔的消息 ID 列表 */
                message_ids?: string;
            };
            header?: never;
            path: {
                /** @description 员工 ID */
                botID: components["parameters"]["BotID"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 员工规格包与原始 JSON */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        spec: components["schemas"]["BotSpecPackage"];
                        raw_json: string;
                    };
                };
            };
            default: components["responses"]["Error"];
        };
    };
    listBotAuthorizations: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description 员工 ID */
                botID: components["parameters"]["BotID"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 已授权限与可授权范围清单 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        authorizations: components["schemas"]["BotAuthorizationItem"][];
                        available_scopes: components["schemas"]["AvailableAuthorizationScope"][];
                    };
                };
            };
            default: components["responses"]["Error"];
        };
    };
    saveBotAuthorizations: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description 员工 ID */
                botID: components["parameters"]["BotID"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    authorizations: components["schemas"]["BotAuthorizationItem"][];
                };
            };
        };
        responses: {
            /** @description 保存后的授权列表 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        authorizations: components["schemas"]["BotAuthorizationItem"][];
                    };
                };
            };
            default: components["responses"]["Error"];
        };
    };
    listBotGrants: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description 员工 ID */
                botID: components["parameters"]["BotID"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 员工连接器授权列表 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        grants: components["schemas"]["BotGrantView"][];
                    };
                };
            };
            default: components["responses"]["Error"];
        };
    };
    saveBotGrants: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description 员工 ID */
                botID: components["parameters"]["BotID"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["SaveBotGrantInput"];
            };
        };
        responses: {
            /** @description 保存成功 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["OkResponse"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    getBotUsage: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description 员工 ID */
                botID: components["parameters"]["BotID"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 员工用量与预算汇总 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BotUsageSummary"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    setBotUsageLimit: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description 员工 ID */
                botID: components["parameters"]["BotID"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** Format: int64 */
                    daily_token_limit: number;
                };
            };
        };
        responses: {
            /** @description 更新后的员工用量与预算汇总 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BotUsageSummary"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    listBotSchedules: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description 员工 ID */
                botID: components["parameters"]["BotID"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 例行任务与未来提醒列表 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        schedules: components["schemas"]["Schedule"][];
                        reminders: components["schemas"]["ReminderView"][];
                    };
                };
            };
            default: components["responses"]["Error"];
        };
    };
    saveBotSchedule: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description 员工 ID */
                botID: components["parameters"]["BotID"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["SaveScheduleInput"];
            };
        };
        responses: {
            /** @description 保存后的例行任务 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Schedule"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    deleteBotSchedule: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description 员工 ID */
                botID: components["parameters"]["BotID"];
                scheduleID: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 删除成功 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DeletedResponse"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    runBotScheduleNow: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description 员工 ID */
                botID: components["parameters"]["BotID"];
                scheduleID: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 立即触发入队回执 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        turn_id: string;
                        queued: boolean;
                        message_id: string;
                        session_id: string;
                    };
                };
            };
            default: components["responses"]["Error"];
        };
    };
    listBotDeliverables: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description 员工 ID */
                botID: components["parameters"]["BotID"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 交付物列表 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        deliverables: components["schemas"]["Deliverable"][];
                    };
                };
            };
            default: components["responses"]["Error"];
        };
    };
    getDeliverableContent: {
        parameters: {
            query?: {
                format?: "json";
                download?: boolean;
            };
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 交付物原始内容或 JSON 包装 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/octet-stream": string;
                    "application/json": components["schemas"]["DeliverableContentJSON"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    deleteDeliverable: {
        parameters: {
            query?: {
                bot_id?: string;
            };
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 删除成功 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DeletedResponse"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    getBotExportDraft: {
        parameters: {
            query: {
                draft_id: string;
            };
            header?: never;
            path: {
                /** @description 员工 ID */
                botID: components["parameters"]["BotID"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 导出草稿 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ExportDraft"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    createBotExportDraft: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description 员工 ID */
                botID: components["parameters"]["BotID"];
            };
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": {
                    memories?: string[];
                    skills?: string[];
                    getting_started?: string;
                };
            };
        };
        responses: {
            /** @description 导出草稿 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ExportDraft"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    getBotShare: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description 员工 ID */
                botID: components["parameters"]["BotID"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 分享状态 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BotShareStatus"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    publishBotShare: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description 员工 ID */
                botID: components["parameters"]["BotID"];
            };
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": {
                    draft_id?: string;
                    include_chats?: boolean;
                    message_ids?: string[];
                };
            };
        };
        responses: {
            /** @description 发布后的分享信息与规格包 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BotSharePublishResponse"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    revokeBotShare: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description 员工 ID */
                botID: components["parameters"]["BotID"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 撤销结果 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        revoked: boolean;
                    };
                };
            };
            default: components["responses"]["Error"];
        };
    };
    previewBotShare: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                token: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 分享预览内容 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["BotSharePreviewResponse"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    importBotShare: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                token: string;
            };
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": {
                    runner_id?: string;
                    include_chats?: boolean;
                };
            };
        };
        responses: {
            /** @description 导入创建的员工 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Bot"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    listMarketTemplates: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 集市模板列表 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        templates: components["schemas"]["MarketTemplate"][];
                    };
                };
            };
            default: components["responses"]["Error"];
        };
    };
    importMarketTemplate: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": {
                    runner_id?: string;
                };
            };
        };
        responses: {
            /** @description 导入创建的员工 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Bot"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    listBotMemories: {
        parameters: {
            query?: {
                tier?: "all" | "hot" | "cold";
                include_archived?: boolean;
            };
            header?: never;
            path: {
                /** @description 员工 ID */
                botID: components["parameters"]["BotID"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 员工记忆列表与配额 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ScopedMemoryListResponse"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    createBotMemory: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description 员工 ID */
                botID: components["parameters"]["BotID"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["MemoryContentRequest"];
            };
        };
        responses: {
            /** @description 创建后的记忆条目 */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SaveMemoryResponse"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    listBotMemoryJournal: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description 员工 ID */
                botID: components["parameters"]["BotID"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 记忆变更日志列表 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        journal: components["schemas"]["MemoryJournal"][];
                    };
                };
            };
            default: components["responses"]["Error"];
        };
    };
    tidyBotMemories: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description 员工 ID */
                botID: components["parameters"]["BotID"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 整理应用的变更条数 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        applied: number;
                    };
                };
            };
            default: components["responses"]["Error"];
        };
    };
    deleteBotMemory: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description 员工 ID */
                botID: components["parameters"]["BotID"];
                memoryID: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 删除成功 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["StatusOkResponse"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    replaceBotMemory: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description 员工 ID */
                botID: components["parameters"]["BotID"];
                memoryID: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["MemoryContentRequest"];
            };
        };
        responses: {
            /** @description 改写后的记忆条目 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ReplaceMemoryResponse"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    listTeamMemories: {
        parameters: {
            query?: {
                tier?: "all" | "hot" | "cold";
                include_archived?: boolean;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 团队记忆列表与配额 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ScopedMemoryListResponse"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    createTeamMemory: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["MemoryContentRequest"];
            };
        };
        responses: {
            /** @description 创建后的团队记忆条目 */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SaveMemoryResponse"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    listTeamMemoryJournal: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 团队记忆变更日志列表 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        journal: components["schemas"]["MemoryJournal"][];
                    };
                };
            };
            default: components["responses"]["Error"];
        };
    };
    deleteTeamMemory: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                memoryID: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 删除成功 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["StatusOkResponse"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    replaceTeamMemory: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                memoryID: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["MemoryContentRequest"];
            };
        };
        responses: {
            /** @description 改写后的团队记忆条目 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ReplaceMemoryResponse"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    undoMemoryJournal: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 撤销结果与新增的 undo 日志记录 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @constant */
                        status: "ok";
                        undo_entry: components["schemas"]["MemoryJournal"];
                    };
                };
            };
            default: components["responses"]["Error"];
        };
    };
    getMachineStatus: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 云端办公电脑与本机 Runner 状态 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MachineStatusResponse"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    wakeMachine: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 唤醒后的沙箱实例状态 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SandboxInstance"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    createMachineDesktopSession: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 短时效远程桌面 iframe 启动地址 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        /** @description 相对路径形式的 noVNC 启动地址（含短时效 ticket） */
                        vnc_url: string;
                    };
                };
            };
            /** @description 云电脑尚未就绪（code=machine_not_ready） */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorBody"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    launchMachineDesktop: {
        parameters: {
            query: {
                /** @description 由 POST /api/v1/machine/desktop/session 签发的短时效桌面票据 */
                ticket: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 下发 HttpOnly 会话 Cookie 并重定向至代理后的 noVNC 页面 */
            302: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            default: components["responses"]["Error"];
        };
    };
    listSandboxes: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 沙箱实例列表 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        sandboxes: components["schemas"]["SandboxInstance"][];
                    };
                };
            };
            default: components["responses"]["Error"];
        };
    };
    provisionSandbox: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": components["schemas"]["ProvisionSandboxRequest"];
            };
        };
        responses: {
            /** @description 新分配或复用的沙箱实例 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SandboxInstance"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    releaseSandbox: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                sandboxID: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 释放成功 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        released: boolean;
                    };
                };
            };
            default: components["responses"]["Error"];
        };
    };
    listRunners: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 在线 Runner 列表 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        runners: components["schemas"]["RunnerSummary"][];
                    };
                };
            };
            default: components["responses"]["Error"];
        };
    };
    listWorkspaceFiles: {
        parameters: {
            query: {
                runner_id: string;
                max_files?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 工作区快照 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["WorkspaceSnapshotResult"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    readWorkspaceFile: {
        parameters: {
            query: {
                runner_id: string;
                path: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 文件内容 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        path: string;
                        content: string;
                    };
                };
            };
            default: components["responses"]["Error"];
        };
    };
    uploadBotWorkspaceFilePost: {
        parameters: {
            query?: {
                name?: string;
            };
            header?: never;
            path: {
                /** @description 员工 ID */
                botID: components["parameters"]["BotID"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["UploadFileBase64Request"];
                "multipart/form-data": {
                    /** Format: binary */
                    file?: string;
                };
                "application/octet-stream": string;
            };
        };
        responses: {
            /** @description 上传成功 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["UploadFileResponse"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    getTakeoverStatus: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description 员工 ID */
                botID: components["parameters"]["BotID"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 接管租约状态 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["TakeoverLeaseView"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    acquireTakeover: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description 员工 ID */
                botID: components["parameters"]["BotID"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    conn_id: string;
                    target_url?: string;
                };
            };
        };
        responses: {
            /** @description 已获取的接管租约 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["TakeoverLeaseView"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    touchTakeover: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description 员工 ID */
                botID: components["parameters"]["BotID"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    conn_id: string;
                };
            };
        };
        responses: {
            /** @description 续期结果 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        ok: boolean;
                        /** Format: int64 */
                        lease_until_ms: number;
                    };
                };
            };
            default: components["responses"]["Error"];
        };
    };
    releaseTakeover: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description 员工 ID */
                botID: components["parameters"]["BotID"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    conn_id: string;
                    note?: string;
                };
            };
        };
        responses: {
            /** @description 交还结果 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        released: boolean;
                        resolved_action_ids: string[];
                    };
                };
            };
            default: components["responses"]["Error"];
        };
    };
    listDevices: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 设备列表 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        devices: components["schemas"]["DeviceView"][];
                    };
                };
            };
            default: components["responses"]["Error"];
        };
    };
    setDeviceGrant: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Runner / 设备 ID */
                runnerID: components["parameters"]["RunnerID"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    grant: components["schemas"]["DeviceGrant"];
                    name?: string;
                };
            };
        };
        responses: {
            /** @description 更新后的设备视图 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        device: components["schemas"]["DeviceView"];
                    };
                };
            };
            default: components["responses"]["Error"];
        };
    };
    deleteDevice: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                /** @description Runner / 设备 ID */
                runnerID: components["parameters"]["RunnerID"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 删除结果 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DeletedResponse"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    deleteDeviceRule: {
        parameters: {
            query: {
                rule: string;
            };
            header?: never;
            path: {
                /** @description Runner / 设备 ID */
                runnerID: components["parameters"]["RunnerID"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 剩余规则列表 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        runner_id: string;
                        allow_rules: string[];
                    };
                };
            };
            default: components["responses"]["Error"];
        };
    };
    listEcosystemConnections: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 连接器列表 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        connections: components["schemas"]["AppConnection"][];
                    };
                };
            };
            default: components["responses"]["Error"];
        };
    };
    saveEcosystemConnection: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["SaveConnectionInput"];
            };
        };
        responses: {
            /** @description 保存后的连接器 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AppConnection"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    testEcosystemConnectionByID: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": components["schemas"]["SaveConnectionInput"];
            };
        };
        responses: {
            /** @description 探测结果 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ProbeResult"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    testEcosystemConnectionDraft: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["SaveConnectionInput"];
            };
        };
        responses: {
            /** @description 探测结果 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ProbeResult"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    deleteEcosystemConnection: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 删除成功 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DeletedResponse"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    listEcosystemConnectionTools: {
        parameters: {
            query?: {
                refresh?: boolean;
            };
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 远程 MCP 工具列表 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        tools: components["schemas"]["RemoteMcpTool"][];
                    };
                };
            };
            default: components["responses"]["Error"];
        };
    };
    listAppsCatalog: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 应用目录列表 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        apps: components["schemas"]["CatalogApp"][];
                    };
                };
            };
            default: components["responses"]["Error"];
        };
    };
    connectCatalogApp: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                appID: string;
            };
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": {
                    token?: string;
                    endpoint_url?: string;
                    bot_id?: string;
                };
            };
        };
        responses: {
            /** @description 创建或更新的连接器 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AppConnection"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    startAppOAuth: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    slug: string;
                    client_id?: string;
                    client_secret?: string;
                    redirect_uri?: string;
                    return_origin?: string;
                    endpoint_url?: string;
                    bot_id?: string;
                };
            };
        };
        responses: {
            /** @description OAuth 授权地址 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        authorize_url: string;
                    };
                };
            };
            default: components["responses"]["Error"];
        };
    };
    startAppDeviceFlow: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": {
                    slug?: string;
                    client_id?: string;
                };
            };
        };
        responses: {
            /** @description Device Flow 状态 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DeviceFlowStatus"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    getAppDeviceFlowStatus: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                flowID: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Device Flow 当前状态 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DeviceFlowStatus"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    cancelAppDeviceFlow: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                flowID: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 取消成功 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CancelledResponse"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    listSkills: {
        parameters: {
            query?: {
                bot_id?: string;
                include_body?: boolean;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 技能列表 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        skills: components["schemas"]["Skill"][];
                    };
                };
            };
            default: components["responses"]["Error"];
        };
    };
    saveSkill: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["SaveSkillInput"];
            };
        };
        responses: {
            /** @description 保存后的技能 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Skill"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    getSkillByName: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                name: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 技能详情 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Skill"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    getSkill: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 技能详情 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Skill"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    deleteSkill: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 删除成功 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DeletedResponse"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    undoSkill: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": {
                    expect_sha256?: string;
                };
            };
        };
        responses: {
            /** @description 回滚后的技能 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Skill"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    listChannels: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 消息通道状态列表 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        channels: components["schemas"]["ChannelStatusView"][];
                    };
                };
            };
            default: components["responses"]["Error"];
        };
    };
    getChannelStatus: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                channel: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 消息通道配置与状态 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ChannelStatusView"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    configureChannel: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                channel: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ChannelConfigInput"];
            };
        };
        responses: {
            /** @description 保存后的通道状态 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ChannelStatusView"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    generateChannelBindCode: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                channel: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 绑定码与指引 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        channel_id: string;
                        code: string;
                        instruction: string;
                        expires_in_sec: number;
                    };
                };
            };
            default: components["responses"]["Error"];
        };
    };
    setChannelAwayMode: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                channel: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    away: boolean;
                };
            };
        };
        responses: {
            /** @description 更新后的通道状态 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ChannelStatusView"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    setChannelPushPolicy: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                channel: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    push_enabled?: boolean;
                    push_delay_sec?: number;
                };
            };
        };
        responses: {
            /** @description 更新后的通道状态 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ChannelStatusView"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    startChannelScan: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                channel: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 接入引导流程状态 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ChannelOnboardingStatus"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    getChannelScanStatus: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                channel: string;
                flowID: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 接入引导进度状态 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ChannelOnboardingStatus"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    channelGatewayInboundMessage: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                channel: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ChannelInboundMessageRequest"];
            };
        };
        responses: {
            /** @description 消息投递结果（含去重或未绑定提示） */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["JSONObject"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    channelGatewayInboundApproval: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                channel: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ChannelInboundApprovalRequest"];
            };
        };
        responses: {
            /** @description 审批处理结果 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["JSONObject"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    channelGatewayInboundQuestion: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                channel: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ChannelInboundQuestionRequest"];
            };
        };
        responses: {
            /** @description 提问回答处理结果 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["JSONObject"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    channelGatewayInboundRedeemBindCode: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                channel: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ChannelInboundRedeemBindCodeRequest"];
            };
        };
        responses: {
            /** @description 配对核销结果 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["JSONObject"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    channelGatewayInboundOnboardingConnected: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                channel: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ChannelInboundOnboardingConnectedRequest"];
            };
        };
        responses: {
            /** @description 绑定同步结果 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["JSONObject"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    listRemoteWorkspaces: {
        parameters: {
            query?: {
                bot_id?: string;
                engine?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 远程工作区列表 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        workspaces: components["schemas"]["CoderWorkspaceSummary"][];
                        engine_ready: boolean;
                        vcoder_cloud_ready: boolean;
                    };
                };
            };
            default: components["responses"]["Error"];
        };
    };
    wakeRemoteWorkspace: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": {
                    engine?: string;
                    bot_id?: string;
                    workspace_owner?: string;
                };
            };
        };
        responses: {
            /** @description 唤醒后的工作区状态 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["WakeWorkspaceResponse"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    listRemoteTasks: {
        parameters: {
            query?: {
                engine?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 远程任务列表 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        tasks: components["schemas"]["CloudTask"][];
                        engine_ready: boolean;
                        vcoder_cloud_ready: boolean;
                    };
                };
            };
            default: components["responses"]["Error"];
        };
    };
    dispatchRemoteTask: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["DispatchVCoderTaskRequest"];
            };
        };
        responses: {
            /** @description 已派发的任务详情 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["VCoderTaskDetail"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    getRemoteTask: {
        parameters: {
            query?: {
                engine?: string;
            };
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 任务详情与待审批门禁 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["VCoderTaskDetail"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    steerRemoteTask: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    engine?: string;
                    prompt: string;
                    priority?: string;
                };
            };
        };
        responses: {
            /** @description 远程任务引擎透传响应 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["JSONObject"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    approveRemoteTask: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["JSONObject"];
            };
        };
        responses: {
            /** @description 远程任务引擎透传响应 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["JSONObject"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    cancelRemoteTask: {
        parameters: {
            query?: {
                engine?: string;
            };
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 远程任务引擎透传响应 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["JSONObject"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    listCoderWorkspaces: {
        parameters: {
            query?: {
                bot_id?: string;
                engine?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 远程工作区列表 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        workspaces: components["schemas"]["CoderWorkspaceSummary"][];
                        engine_ready?: boolean;
                        vcoder_cloud_ready: boolean;
                    };
                };
            };
            default: components["responses"]["Error"];
        };
    };
    wakeCoderWorkspace: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": {
                    engine?: string;
                    bot_id?: string;
                    workspace_owner?: string;
                };
            };
        };
        responses: {
            /** @description 唤醒后的工作区状态 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["WakeWorkspaceResponse"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    listVCoderTasks: {
        parameters: {
            query?: {
                engine?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 远程任务列表 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        tasks: components["schemas"]["CloudTask"][];
                        engine_ready?: boolean;
                        vcoder_cloud_ready: boolean;
                    };
                };
            };
            default: components["responses"]["Error"];
        };
    };
    dispatchVCoderTask: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["DispatchVCoderTaskRequest"];
            };
        };
        responses: {
            /** @description 已派发的任务详情 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["VCoderTaskDetail"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    getVCoderTask: {
        parameters: {
            query?: {
                engine?: string;
            };
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 任务详情与待审批门禁 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["VCoderTaskDetail"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    steerVCoderTask: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    engine?: string;
                    prompt: string;
                    priority?: string;
                };
            };
        };
        responses: {
            /** @description 远程任务引擎透传响应 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["JSONObject"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    approveVCoderTask: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["JSONObject"];
            };
        };
        responses: {
            /** @description 远程任务引擎透传响应 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["JSONObject"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    cancelVCoderTask: {
        parameters: {
            query?: {
                engine?: string;
            };
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 远程任务引擎透传响应 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["JSONObject"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    getAdminOverview: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 平台管理概览 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AdminOverviewResponse"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    getAdminSystemStatus: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 系统状态 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AdminSystemStatusResponse"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    listAdminMachines: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 云电脑与 Runner 列表 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AdminMachinesResponse"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    getAdminSettings: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 平台配置 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AdminSettingsResponse"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    saveAdminSettings: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["AdminSettingsSaveRequest"];
            };
        };
        responses: {
            /** @description 更新后的平台配置 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AdminSettingsResponse"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    listAdminOperations: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 运维操作只读总览 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AdminOperationsResponse"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    listAdminAuditLogs: {
        parameters: {
            query?: {
                /** @description 返回条数上限（默认 100，最大 500） */
                limit?: number;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 审计日志列表（按时间倒序） */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AdminAuditLogsResponse"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    getAdminHubStatus: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Hub 同步状态 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HubSyncStatus"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    syncAdminHub: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 同步后的 Hub 状态 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HubSyncStatus"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    getAdminHubSettings: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Hub 设置；从未保存时返回建议默认值 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HubSettings"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    saveAdminHubSettings: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["SaveHubSettingsRequest"];
            };
        };
        responses: {
            /** @description 保存后的 Hub 设置 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HubSettings"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    createAdminUser: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["AdminCreateUserRequest"];
            };
        };
        responses: {
            /** @description 已创建的本地账号 */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["LocalAccount"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    deleteAdminUser: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                userID: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 删除成功 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DeletedResponse"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    updateAdminUser: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                userID: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    disabled?: boolean;
                    is_admin?: boolean;
                    password?: string;
                };
            };
        };
        responses: {
            /** @description 更新成功 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["OkResponse"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    revokeAdminUserSessions: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                userID: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 吊销结果 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RevokeSessionsResponse"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    controlAdminMachine: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    user_id?: string;
                    /** @enum {string} */
                    action: "start" | "stop";
                };
            };
        };
        responses: {
            /** @description 启动返回沙箱实例，停止返回停止状态 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SandboxInstance"] | {
                        machine_id: string;
                        /** @constant */
                        status: "stopped";
                    };
                };
            };
            default: components["responses"]["Error"];
        };
    };
    listAdminSkills: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 平台技能列表 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        skills: components["schemas"]["Skill"][];
                    };
                };
            };
            default: components["responses"]["Error"];
        };
    };
    saveAdminSkill: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["SaveSkillInput"];
            };
        };
        responses: {
            /** @description 保存后的技能 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Skill"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    toggleAdminSkill: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": components["schemas"]["ToggleEnabledRequest"];
            };
        };
        responses: {
            /** @description 更新后的技能 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Skill"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    deleteAdminSkill: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 删除成功 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DeletedResponse"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    listAdminMCPCatalog: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 平台应用目录列表 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        apps: components["schemas"]["CatalogApp"][];
                    };
                };
            };
            default: components["responses"]["Error"];
        };
    };
    saveAdminMCPCatalogItem: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["SaveCatalogAppInput"];
            };
        };
        responses: {
            /** @description 保存后的应用目录项 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CatalogApp"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    toggleAdminMCPCatalogItem: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": components["schemas"]["ToggleEnabledRequest"];
            };
        };
        responses: {
            /** @description 更新后的应用目录项 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["CatalogApp"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    deleteAdminMCPCatalogItem: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 删除成功 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DeletedResponse"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    listAdminMarketTemplates: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 集市模板列表 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        templates: components["schemas"]["MarketTemplate"][];
                    };
                };
            };
            default: components["responses"]["Error"];
        };
    };
    saveAdminMarketTemplate: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["AdminSaveMarketTemplateRequest"];
            };
        };
        responses: {
            /** @description 保存后的集市模板 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MarketTemplate"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    toggleAdminMarketTemplate: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": components["schemas"]["ToggleEnabledRequest"];
            };
        };
        responses: {
            /** @description 更新后的集市模板 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["MarketTemplate"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    importAdminMarketBatch: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["AdminImportMarketBatchRequest"];
            };
        };
        responses: {
            /** @description 批量导入结果 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AdminImportMarketBatchResponse"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    deleteAdminMarketTemplate: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                id: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 删除成功 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DeletedResponse"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    listAdminChannels: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 消息通道适配器列表 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        channels: components["schemas"]["ChannelAdapter"][];
                    };
                };
            };
            default: components["responses"]["Error"];
        };
    };
    saveAdminChannel: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["SaveChannelAdapterInput"];
            };
        };
        responses: {
            /** @description 保存后的通道适配器 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ChannelAdapter"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    toggleAdminChannel: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                channel: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ToggleEnabledRequest"];
            };
        };
        responses: {
            /** @description 更新后的通道适配器 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ChannelAdapter"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    deleteAdminChannel: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                channel: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 删除成功 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DeletedResponse"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    listAdminRemoteTaskEngines: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 远程任务引擎列表 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        engines: components["schemas"]["RemoteTaskEngine"][];
                    };
                };
            };
            default: components["responses"]["Error"];
        };
    };
    saveAdminRemoteTaskEngine: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["SaveRemoteTaskEngineInput"];
            };
        };
        responses: {
            /** @description 保存后的远程任务引擎 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RemoteTaskEngine"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    toggleAdminRemoteTaskEngine: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                engine: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ToggleEnabledRequest"];
            };
        };
        responses: {
            /** @description 更新后的远程任务引擎 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RemoteTaskEngine"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
    deleteAdminRemoteTaskEngine: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                engine: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description 删除成功 */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["DeletedResponse"];
                };
            };
            default: components["responses"]["Error"];
        };
    };
}
