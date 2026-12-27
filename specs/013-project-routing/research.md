# 决策
channels.js:27 入队前已有 kind、target、text，比分类完成时读取映射更稳定。沿用本地 board 同步事务，不引入服务器；旧 botProjects 只处理未迁移实例。保留 null 区别于旧问题缺字段。群范围不得扩大白名单。
